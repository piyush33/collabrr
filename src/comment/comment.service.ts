// src/comment/comment.service.ts
//
// Comments and replies on a card. Who wrote them comes from the login (the
// controller), never the request body; the picture is the author's
// current profile picture. Authors can delete their own; a card's author
// can delete any comment on it.
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Comment } from './comment.entity';
import { Reply } from './reply.entity';
import { Homefeed } from '../homefeed/homefeed.entity';
import { ProfileUser } from '../profileusers/profileuser.entity';
import { NotificationService } from '../notification/notification.service';

const MAX = 4000;
const clean = (s: unknown) => {
  const t = typeof s === 'string' ? s.trim() : '';
  if (!t) throw new BadRequestException('Write something first');
  if (t.length > MAX)
    throw new BadRequestException(`Keep it under ${MAX} characters`);
  return t;
};

@Injectable()
export class CommentService {
  constructor(
    @InjectRepository(Comment)
    private commentRepository: Repository<Comment>,
    @InjectRepository(Reply)
    private replyRepository: Repository<Reply>,
    @InjectRepository(Homefeed)
    private homefeedRepository: Repository<Homefeed>,
    @InjectRepository(ProfileUser)
    private profiles: Repository<ProfileUser>,
    private readonly notifications: NotificationService,
  ) {}

  private async picture(username: string) {
    const p = await this.profiles.findOne({ where: { username } });
    return p?.image ?? null;
  }

  async addComment(card: Homefeed, username: string, text: unknown) {
    const comment = this.commentRepository.create({
      username,
      image: await this.picture(username),
      comment: clean(text),
      homefeedItem: card,
      organization: card.organization,
    });
    const saved = await this.commentRepository.save(comment);
    await this.notifications
      .createCommentNotifications(card.id, username, saved.comment)
      .catch(() => undefined);
    return { ...saved, homefeedItem: undefined, replies: [] };
  }

  /** The card a comment is on (for the visibility check). */
  async cardOfComment(commentId: number): Promise<number> {
    const c = await this.commentRepository.findOne({
      where: { id: commentId },
      relations: ['homefeedItem'],
    });
    if (!c?.homefeedItem) throw new NotFoundException('Comment not found');
    return c.homefeedItem.id;
  }

  async addReply(commentId: number, username: string, text: unknown) {
    const comment = await this.commentRepository.findOne({
      where: { id: commentId },
      relations: ['homefeedItem'],
    });
    if (!comment) throw new NotFoundException('Comment not found');
    const reply = this.replyRepository.create({
      username,
      image: await this.picture(username),
      reply: clean(text),
      comment,
    });
    const saved = await this.replyRepository.save(reply);
    if (comment.homefeedItem)
      await this.notifications
        .createCommentNotifications(comment.homefeedItem.id, username, saved.reply, comment.username)
        .catch(() => undefined);
    return { ...saved, comment: undefined };
  }

  /** Oldest first, replies oldest first. */
  async getComments(cardId: number) {
    return this.commentRepository.find({
      where: { homefeedItem: { id: cardId } },
      relations: ['replies'],
      order: {
        createdAt: 'ASC',
        id: 'ASC',
        replies: { createdAt: 'ASC', id: 'ASC' },
      },
    });
  }

  async deleteComment(commentId: number, username: string) {
    const c = await this.commentRepository.findOne({
      where: { id: commentId },
      relations: ['homefeedItem', 'homefeedItem.createdBy'],
    });
    if (!c) throw new NotFoundException('Comment not found');
    const cardAuthor =
      c.homefeedItem?.createdBy?.username ?? c.homefeedItem?.username;
    if (c.username !== username && cardAuthor !== username)
      throw new ForbiddenException('Only its author can delete this comment');
    await this.commentRepository.delete(c.id);
    return { id: c.id, deleted: true };
  }

  async deleteReply(replyId: number, username: string) {
    const r = await this.replyRepository.findOne({
      where: { id: replyId },
      relations: [
        'comment',
        'comment.homefeedItem',
        'comment.homefeedItem.createdBy',
      ],
    });
    if (!r) throw new NotFoundException('Reply not found');
    const card = r.comment?.homefeedItem;
    const cardAuthor = card?.createdBy?.username ?? card?.username;
    if (r.username !== username && cardAuthor !== username)
      throw new ForbiddenException('Only its author can delete this reply');
    await this.replyRepository.delete(r.id);
    return { id: r.id, deleted: true };
  }
}
