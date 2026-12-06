// src/homefeed/think/converge.service.ts
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'crypto';
import { DataSource, Repository } from 'typeorm';
import { NotificationService } from 'src/notification/notification.service';
import {
  ConvergeDecision,
  ConvergePoint,
  ConvergeReading,
  ConvergeTimer,
  ConvergeVote,
} from './think.entities';

const MAX_TIMER_MS = 7 * 24 * 3600 * 1000;

// Is a "new" point really a reworded copy of an existing one? (Same cited
// cards, or the same question in other words.)
const STOP = new Set(
  'a an the of to for in on and or vs versus should we our is are be how what which do does it this that with as by'.split(
    ' ',
  ),
);
const words = (t: string) =>
  new Set(
    (t || '')
      .toLowerCase()
      .replace(/[^a-z0-9 ]+/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length > 2 && !STOP.has(w)),
  );
const jaccard = <T>(a: Set<T>, b: Set<T>) => {
  if (!a.size || !b.size) return 0;
  let n = 0;
  for (const x of a) if (b.has(x)) n++;
  return n / (a.size + b.size - n);
};
const cardsOf = (p: Pick<ConvergePoint, 'positions'>) =>
  new Set((p.positions ?? []).flatMap((x) => x.cardIds ?? []));
function sameTension(
  a: Pick<ConvergePoint, 'question' | 'positions'>,
  b: Pick<ConvergePoint, 'question' | 'positions'>,
) {
  const ca = cardsOf(a);
  const cb = cardsOf(b);
  const shared = [...ca].filter((x) => cb.has(x)).length;
  const small = Math.min(ca.size, cb.size);
  const cardOverlap = small ? shared / small : 0;
  const wordOverlap = jaccard(words(a.question), words(b.question));
  // Nearly the same cards, or half the same cards with a related question,
  // or clearly the same question.
  return (
    cardOverlap >= 0.8 ||
    (cardOverlap >= 0.5 && wordOverlap >= 0.1) ||
    wordOverlap >= 0.5
  );
}

export type ConvergeState = {
  analysis: {
    points: ConvergePoint[];
    generatedAt: string;
    signature: string;
  } | null;
  votes: Record<string, Record<string, number>>;
  /** Calls made by a decider: the chosen position (null = deferred), why, and the vote then. */
  decisions: Record<
    string,
    {
      position: number | null;
      reason: string;
      decidedBy: string;
      decidedAt: string;
      tally: { counts: number[]; voted: number; eligible: number };
    }
  >;
  timers: Record<
    string,
    {
      deadline: number | null;
      remaining: number | null;
      running: boolean;
      setBy: string;
    }
  >;
};

type AiPoint = Omit<ConvergePoint, 'id'> & { previousId?: string };

/**
 * Converge state for a space: the open points from the latest reading, the
 * votes on their positions and their timers. A point is locked once anyone
 * has voted on it or set a timer: later readings can't drop, merge or
 * reword it, and it only leaves by converging (then being found settled).
 */
@Injectable()
export class ConvergeService {
  constructor(
    @InjectRepository(ConvergeReading)
    private readonly readings: Repository<ConvergeReading>,
    @InjectRepository(ConvergeVote)
    private readonly votes: Repository<ConvergeVote>,
    @InjectRepository(ConvergeTimer)
    private readonly timers: Repository<ConvergeTimer>,
    @InjectRepository(ConvergeDecision)
    private readonly decisions: Repository<ConvergeDecision>,
    @InjectDataSource() private readonly db: DataSource,
    private readonly notifications: NotificationService,
  ) {}

  async state(layerId: number): Promise<ConvergeState> {
    const [reading, votes, timers, decisions] = await Promise.all([
      this.readings.findOne({ where: { layer: { id: layerId } } }),
      this.votes.find({ where: { layer: { id: layerId } } }),
      this.timers.find({ where: { layer: { id: layerId } } }),
      this.decisions.find({ where: { layer: { id: layerId } } }),
    ]);
    const d: ConvergeState['decisions'] = {};
    for (const row of decisions)
      d[row.pointId] = {
        position: row.position,
        reason: row.reason,
        decidedBy: row.decidedBy,
        decidedAt: new Date(row.decidedAt).toISOString(),
        tally: row.tally,
      };
    const v: ConvergeState['votes'] = {};
    for (const row of votes)
      (v[row.pointId] ??= {})[row.username] = row.position;
    const t: ConvergeState['timers'] = {};
    for (const row of timers)
      t[row.pointId] = {
        deadline: row.deadline ? new Date(row.deadline).getTime() : null,
        remaining: row.remainingMs != null ? Number(row.remainingMs) : null,
        running: row.running,
        setBy: row.setBy,
      };
    return {
      analysis: reading
        ? {
            points: reading.points ?? [],
            generatedAt: new Date(reading.updatedAt).toISOString(),
            signature: reading.signature,
          }
        : null,
      votes: v,
      decisions: d,
      timers: t,
    };
  }

  /** Points the next reading must treat as locked or converged. */
  async previousFor(
    layerId: number,
    mode: 'fresh' | 'update',
    convergedIds: string[],
  ) {
    const s = await this.state(layerId);
    const isLocked = (id: string) =>
      Object.keys(s.votes[id] ?? {}).length > 0 ||
      !!s.timers[id] ||
      !!s.decisions[id];
    const all = s.analysis?.points ?? [];
    return (mode === 'update' ? all : all.filter((p) => isLocked(p.id))).map(
      ({ id, phase, question, positions }) => ({
        id,
        phase,
        question,
        positions,
        locked: isLocked(id),
        converged: convergedIds.includes(id),
      }),
    );
  }

  /** Apply a new reading ("fresh" = Read again, "update" = after cards changed). */
  async applyReading(
    layerId: number,
    mode: 'fresh' | 'update',
    aiPoints: AiPoint[],
    signature: string,
    convergedIds: string[],
  ) {
    const s = await this.state(layerId);
    const isLocked = (id: string) =>
      Object.keys(s.votes[id] ?? {}).length > 0 ||
      !!s.timers[id] ||
      !!s.decisions[id];
    const converged = new Set(convergedIds);
    const before = new Map((s.analysis?.points ?? []).map((p) => [p.id, p]));
    const points: ConvergePoint[] = [];
    const kept = new Set<string>();

    for (const p of aiPoints) {
      const old = p.previousId ? before.get(p.previousId) : undefined;
      if (old && !kept.has(old.id) && (mode === 'update' || isLocked(old.id))) {
        // Same point: locked ones stay exactly as they were; others take the new status.
        points.push(
          isLocked(old.id)
            ? old
            : {
                ...old,
                status: p.status ?? old.status,
                missing: p.missing ?? old.missing,
                leaning: p.leaning ?? old.leaning,
              },
        );
        kept.add(old.id);
      } else if (!old) {
        // A reworded copy of a locked point is the same tension: keep the original.
        if (
          [...before.values()].some((o) => isLocked(o.id) && sameTension(p, o))
        )
          continue;
        const { previousId: _drop, ...rest } = p;
        void _drop;
        points.push({ ...rest, id: randomUUID() });
      }
    }
    // Locked points the reading left out stay, unless they have converged.
    for (const old of before.values()) {
      if (!kept.has(old.id) && isLocked(old.id) && !converged.has(old.id)) {
        points.push(old);
        kept.add(old.id);
      }
    }

    const layer = { id: layerId } as ConvergeReading['layer'];
    const existing = await this.readings.findOne({
      where: { layer: { id: layerId } },
    });
    await this.readings.save({ ...(existing ?? {}), layer, points, signature });

    // Votes and timers follow the points that stayed.
    const gone = [...before.keys()].filter((id) => !kept.has(id));
    if (gone.length) {
      await this.votes
        .createQueryBuilder()
        .delete()
        .where('"layerId" = :layerId AND "pointId" IN (:...gone)', {
          layerId,
          gone,
        })
        .execute();
      await this.timers
        .createQueryBuilder()
        .delete()
        .where('"layerId" = :layerId AND "pointId" IN (:...gone)', {
          layerId,
          gone,
        })
        .execute();
      await this.decisions
        .createQueryBuilder()
        .delete()
        .where('"layerId" = :layerId AND "pointId" IN (:...gone)', {
          layerId,
          gone,
        })
        .execute();
    }
    return this.state(layerId);
  }

  private async pointExists(layerId: number, pointId: string) {
    const reading = await this.readings.findOne({
      where: { layer: { id: layerId } },
    });
    if (!reading?.points?.some((p) => p.id === pointId))
      throw new BadRequestException('Unknown point');
    return reading.points.find((p) => p.id === pointId)!;
  }

  /** Back a position (index), or withdraw (null). One vote per person per point. */
  async vote(
    layerId: number,
    username: string,
    pointId: string,
    position: number | null,
  ) {
    const point = await this.pointExists(layerId, pointId);
    const where = { layer: { id: layerId }, pointId, username };
    if (position === null || position === undefined) {
      await this.votes.delete(where);
    } else {
      const idx = Number(position);
      if (!Number.isInteger(idx) || idx < 0 || idx >= point.positions.length)
        throw new BadRequestException('Unknown position');
      const existing = await this.votes.findOne({ where });
      await this.votes.save({
        ...(existing ?? {}),
        layer: { id: layerId } as ConvergeVote['layer'],
        pointId,
        username,
        position: idx,
      });
    }
    return this.state(layerId);
  }

  /** Set (durationMs), pause, resume or clear a point's timer. Anyone in the space can. */
  async timer(
    layerId: number,
    username: string,
    pointId: string,
    op: string,
    durationMs?: number,
  ) {
    await this.pointExists(layerId, pointId);
    const where = { layer: { id: layerId }, pointId };
    const t = await this.timers.findOne({ where });
    const now = Date.now();
    if (op === 'set') {
      const ms = Number(durationMs);
      if (!Number.isFinite(ms) || ms < 60_000 || ms > MAX_TIMER_MS)
        throw new BadRequestException(
          'Timer must be between 1 minute and 7 days',
        );
      await this.timers.save({
        ...(t ?? {}),
        layer: { id: layerId } as ConvergeTimer['layer'],
        pointId,
        deadline: new Date(now + ms),
        remainingMs: null,
        running: true,
        setBy: username,
      });
    } else if (op === 'pause' && t?.running && t.deadline) {
      await this.timers.save({
        ...t,
        running: false,
        remainingMs: String(Math.max(0, new Date(t.deadline).getTime() - now)),
        deadline: null,
      });
    } else if (op === 'resume' && t && !t.running && t.remainingMs != null) {
      await this.timers.save({
        ...t,
        running: true,
        deadline: new Date(now + Number(t.remainingMs)),
        remainingMs: null,
      });
    } else if (op === 'clear') {
      if (t) await this.timers.remove(t);
    } else if (!['pause', 'resume'].includes(op)) {
      throw new BadRequestException('Unknown timer action');
    }
    return this.state(layerId);
  }

  // ---------- calls by a decider ----------

  /**
   * Who may make the call in a space: its creator, workspace owners and
   * admins, and members marked as deciders.
   */
  async canDecide(orgId: number, layerId: number, username: string) {
    const [r] = await this.db.query(
      `SELECT (l."createdById" = u.id) AS creator, m.role,
         EXISTS (SELECT 1 FROM layer_member lm WHERE lm."layerId" = l.id AND lm."userId" = u.id AND lm."isActive" AND lm."canDecide") AS decider
       FROM linked_card_layer l
       JOIN profile_user u ON u.username = $3
       JOIN organization_member m ON m."organizationId" = l."organizationId" AND m."userId" = u.id AND m."isActive"
       WHERE l.id = $2 AND l."organizationId" = $1`,
      [orgId, layerId, username],
    );
    return (
      !!r &&
      (r.creator || r.decider || r.role === 'owner' || r.role === 'admin')
    );
  }

  /** Everyone who can decide in a space, for the panel ("@priya can make the call"). */
  async deciders(orgId: number, layerId: number): Promise<string[]> {
    const rows: { username: string }[] = await this.db.query(
      `SELECT DISTINCT u.username FROM profile_user u
       JOIN organization_member m ON m."userId" = u.id AND m."organizationId" = $1 AND m."isActive"
       JOIN linked_card_layer l ON l.id = $2 AND l."organizationId" = $1
       WHERE l."createdById" = u.id OR m.role IN ('owner', 'admin')
          OR EXISTS (SELECT 1 FROM layer_member lm WHERE lm."layerId" = l.id AND lm."userId" = u.id AND lm."isActive" AND lm."canDecide")
       ORDER BY u.username`,
      [orgId, layerId],
    );
    return rows.map((r) => r.username);
  }

  /** The vote on a point now: counts per position among the space's voters. */
  private async tallyNow(layerId: number, pointId: string, positions: number) {
    const voters: { username: string }[] = await this.db.query(
      `SELECT u.username FROM layer_member lm JOIN profile_user u ON u.id = lm."userId"
       WHERE lm."layerId" = $1 AND lm."isActive"
       UNION SELECT h.username FROM homefeed h WHERE h."layerId" = $1 AND h.username IS NOT NULL`,
      [layerId],
    );
    const eligible = new Set(voters.map((v) => v.username));
    const votes = await this.votes.find({
      where: { layer: { id: layerId }, pointId },
    });
    const counts = Array.from({ length: positions }, () => 0);
    let voted = 0;
    for (const v of votes) {
      if (
        !eligible.has(v.username) ||
        v.position < 0 ||
        v.position >= positions
      )
        continue;
      counts[v.position]++;
      voted++;
    }
    return { counts, voted, eligible: eligible.size };
  }

  /**
   * Make the call on a point: a position (index), or null to defer, with a
   * reason. Closes the point whatever the vote; the vote is kept with it.
   */
  async decide(
    orgId: number,
    layerId: number,
    username: string,
    pointId: string,
    position: number | null,
    reason: string,
  ) {
    if (!(await this.canDecide(orgId, layerId, username)))
      throw new ForbiddenException(
        "Only this space's deciders (its creator, workspace admins, or people they name) can make the call",
      );
    const point = await this.pointExists(layerId, pointId);
    const why = String(reason ?? '')
      .trim()
      .replace(/\s+/g, ' ');
    if (why.length < 3) throw new BadRequestException('Say why, in a line');
    if (why.length > 500)
      throw new BadRequestException('Keep the reason under 500 characters');
    let idx: number | null = null;
    if (position !== null && position !== undefined) {
      idx = Number(position);
      if (!Number.isInteger(idx) || idx < 0 || idx >= point.positions.length)
        throw new BadRequestException('Unknown position');
    }
    const tally = await this.tallyNow(layerId, pointId, point.positions.length);
    const existing = await this.decisions.findOne({
      where: { layer: { id: layerId }, pointId },
    });
    await this.decisions.save({
      ...(existing ?? {}),
      layer: { id: layerId } as ConvergeDecision['layer'],
      pointId,
      position: idx,
      reason: why,
      decidedBy: username,
      tally,
      ...(existing ? { decidedAt: new Date() } : {}),
    });
    // A timer no longer matters once the call is made.
    await this.timers.delete({ layer: { id: layerId }, pointId });
    await this.notifyDecided(orgId, layerId, username, point, idx);
    return this.state(layerId);
  }

  /** Reopen a decided point: back to voting, earlier votes intact. Deciders only. */
  async reopen(
    orgId: number,
    layerId: number,
    username: string,
    pointId: string,
  ) {
    if (!(await this.canDecide(orgId, layerId, username)))
      throw new ForbiddenException(
        "Only this space's deciders can reopen a call",
      );
    await this.pointExists(layerId, pointId);
    await this.decisions.delete({ layer: { id: layerId }, pointId });
    return this.state(layerId);
  }

  /** Tell the people in this point (voters, and authors of its cards) about the call. */
  private async notifyDecided(
    orgId: number,
    layerId: number,
    actor: string,
    point: ConvergePoint,
    idx: number | null,
  ) {
    const cardIds = [
      ...new Set(point.positions.flatMap((p) => p.cardIds ?? [])),
    ];
    const rows: { id: number; username: string }[] = await this.db.query(
      `SELECT DISTINCT u.id, u.username FROM profile_user u
       WHERE u.username IN (SELECT v.username FROM converge_vote v WHERE v."layerId" = $1 AND v."pointId" = $2)
          OR u.username IN (SELECT h.username FROM homefeed h WHERE h."layerId" = $1 AND h.id = ANY($3::int[]))
          OR u.username = $4`,
      [layerId, point.id, cardIds, actor],
    );
    const me = rows.find((r) => r.username === actor);
    if (!me) return;
    const what =
      idx === null ? 'Deferred' : (point.positions[idx]?.stance ?? '');
    const snippet = `${what}: ${point.question}`;
    for (const r of rows)
      if (r.id !== me.id)
        await this.notifications.notify({
          type: 'converge_decided',
          orgId,
          actorId: me.id,
          targetId: r.id,
          layerId,
          snippet,
        });
  }
}
