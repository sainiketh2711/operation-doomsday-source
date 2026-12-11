#!/usr/bin/env bash
# Deploy Operation Doomsday to AWS (CloudFormation + S3/CloudFront).
#
#   ADMIN_PASSWORD='the-organiser-password' ./infra/deploy.sh
#
# The control-room login is ADMIN_USERNAME (default "Doomsday") + ADMIN_PASSWORD.
# The password is never written to git or to AWS in plain text: only a scrypt hash is stored.
#
# Optional environment variables:
#   ADMIN_USERNAME        default Doomsday
#   MAIL_FROM             an Amazon SES verified sender, enables confirmation/reminder emails
#   AWS_REGION            default ap-southeast-2 (Sydney)
#   AWS_PROFILE           which local AWS credentials to use
#   STACK_NAME            default operation-doomsday
#   GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET   enable "Continue with Google"
set -euo pipefail
cd "$(dirname "$0")/.."

: "${ADMIN_PASSWORD:=$( [ -f seed/admin-password.txt ] && tr -d '\n' < seed/admin-password.txt )}"
: "${ADMIN_PASSWORD:?Set ADMIN_PASSWORD (or put it in seed/admin-password.txt, which is git-ignored)}"
ADMIN_USERNAME="${ADMIN_USERNAME:-Doomsday}"
REGION="${AWS_REGION:-ap-southeast-2}"
STACK="${STACK_NAME:-operation-doomsday}"
export AWS_DEFAULT_REGION="$REGION"

ACCOUNT="$(aws sts get-caller-identity --query Account --output text)"
ARTIFACTS="doomsday-artifacts-${ACCOUNT}-${REGION}"
echo "Account $ACCOUNT, region $REGION, stack $STACK"

# 1. bucket for the Lambda zip
if ! aws s3api head-bucket --bucket "$ARTIFACTS" 2>/dev/null; then
  echo "Creating artifact bucket $ARTIFACTS"
  aws s3api create-bucket --bucket "$ARTIFACTS" --region "$REGION" \
    --create-bucket-configuration "LocationConstraint=$REGION" >/dev/null
  aws s3api put-public-access-block --bucket "$ARTIFACTS" \
    --public-access-block-configuration BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true
fi

# 2. package the API
mkdir -p build && rm -f build/backend.zip
(cd backend && zip -qr ../build/backend.zip handler.js app.js store-dynamo.js mailer.js email-template.js)
KEY="backend-$(shasum -a 256 build/backend.zip | cut -c1-16).zip"
aws s3 cp build/backend.zip "s3://$ARTIFACTS/$KEY" --only-show-errors

# 3. infrastructure
ADMIN_HASH="$(ADMIN_PASSWORD="$ADMIN_PASSWORD" node -e "console.log(require('./backend/app').hashPassword(process.env.ADMIN_PASSWORD))")"
PARAMS=(CodeBucket="$ARTIFACTS" CodeKey="$KEY" AdminUsername="$ADMIN_USERNAME" AdminPasswordHash="$ADMIN_HASH" MailFrom="${MAIL_FROM:-}" ExtraSiteHost="${EXTRA_SITE_HOST:-}")
[ -n "${GOOGLE_CLIENT_ID:-}" ] && PARAMS+=(GoogleClientId="$GOOGLE_CLIENT_ID" GoogleClientSecret="${GOOGLE_CLIENT_SECRET:?also set GOOGLE_CLIENT_SECRET}")
aws cloudformation deploy --stack-name "$STACK" --template-file infra/template.yaml \
  --capabilities CAPABILITY_IAM --no-fail-on-empty-changeset --parameter-overrides "${PARAMS[@]}"

out() { aws cloudformation describe-stacks --stack-name "$STACK" --query "Stacks[0].Outputs[?OutputKey=='$1'].OutputValue" --output text; }
SITE_URL="$(out SiteUrl)"; BUCKET="$(out SiteBucketName)"; DIST="$(out DistributionId)"
TABLE="$(out TableName)"; CLIENT="$(out UserPoolClientId)"; DOMAIN="$(out CognitoDomain)"

# 4. website files (+ the generated sign-in config)
HASGOOGLE=false; [ -n "${GOOGLE_CLIENT_ID:-}" ] && HASGOOGLE=true
cat > build/auth-config.js <<JS
window.AUTH_CONFIG = { mode: 'cognito', domain: '$DOMAIN', clientId: '$CLIENT', region: '$REGION', google: $HASGOOGLE };
JS
aws s3 sync . "s3://$BUCKET" --delete --only-show-errors \
  --exclude ".git/*" --exclude ".claude/*" --exclude "backend/*" --exclude "infra/*" --exclude "dev/*" \
  --exclude "seed/*" --exclude "build/*" --exclude "node_modules/*" --exclude "package*.json" \
  --exclude "*.md" --exclude ".gitignore" --exclude "dev-login.html" --exclude "auth-config.js"
aws s3 cp build/auth-config.js "s3://$BUCKET/auth-config.js" --content-type "text/javascript; charset=utf-8" --only-show-errors
aws cloudfront create-invalidation --distribution-id "$DIST" --paths "/*" >/dev/null

# 5. import the teams from the old site (safe to repeat; existing teams are never overwritten)
if [ -f seed/legacy-teams.json ]; then
  [ -d node_modules/@aws-sdk ] || npm install --no-audit --no-fund >/dev/null
  AWS_REGION="$REGION" node backend/seed-legacy.js --table "$TABLE"
fi

echo
echo "Done."
echo "  Website:       $SITE_URL"
echo "  Control room:  $SITE_URL/admin.html   (username: $ADMIN_USERNAME)"
echo "  Google redirect URI to register: https://$DOMAIN/oauth2/idpresponse"
