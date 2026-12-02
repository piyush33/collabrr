# Infrastructure

## collabrr-auth-secret.yaml

The JWT signing secret and the permission for the Elastic Beanstalk instance
role to read it. Deployed as the `collabrr-auth-secret` stack in ap-south-1:

```sh
aws cloudformation deploy --region ap-south-1 --stack-name collabrr-auth-secret \
  --template-file infra/collabrr-auth-secret.yaml --capabilities CAPABILITY_NAMED_IAM
```

Then set `JWT_SECRET_ARN` on the EB environment to the stack's `JwtSecretArn`
output. The backend reads the secret at startup (`src/secrets.ts`) and won't
start without it. Rotating the secret signs everyone out.
