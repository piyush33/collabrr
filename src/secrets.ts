// src/secrets.ts
//
// Load secrets before the app (and its modules) are imported. JWT_SECRET
// can be given directly, or as the ARN of a Secrets Manager secret
// (JWT_SECRET_ARN), read with the instance role. The app refuses to start
// without one: tokens must never be signed with a guessable default.
import * as AWS from 'aws-sdk';

export async function loadSecrets() {
  if (!process.env.JWT_SECRET && process.env.JWT_SECRET_ARN) {
    const region =
      process.env.JWT_SECRET_ARN.split(':')[3] || process.env.AWS_REGION;
    const sm = new AWS.SecretsManager({ region });
    const out = await sm
      .getSecretValue({ SecretId: process.env.JWT_SECRET_ARN })
      .promise();
    if (out.SecretString) process.env.JWT_SECRET = out.SecretString.trim();
  }
  if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32)
    throw new Error(
      'JWT_SECRET (or JWT_SECRET_ARN) must be set to a secret of 32+ characters',
    );
}
