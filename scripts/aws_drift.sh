#!/usr/bin/env bash
# Checks that what runs in AWS still matches infra/aws, so a change made in the console can't hide.
# Usage: scripts/aws_drift.sh <region>:<stack> ...   Prints each stack's state; exits 1 if any differs.
# CloudFormation compares the live settings of every resource type it can check with the last deploy.
set -uo pipefail
status=0
for target in "$@"; do
  region=${target%%:*} stack=${target#*:}
  id=$(aws cloudformation detect-stack-drift --region "$region" --stack-name "$stack" \
    --query StackDriftDetectionId --output text) || { echo "::warning title=Drift check failed::$stack"; status=1; continue; }
  detection=""
  while :; do
    if ! line=$(aws cloudformation describe-stack-drift-detection-status --region "$region" \
      --stack-drift-detection-id "$id" --query '[DetectionStatus,StackDriftStatus,DetectionStatusReason]' --output text); then
      detection=CHECK_FAILED
      break
    fi
    read -r detection drift reason <<< "$line"
    [ "$detection" = DETECTION_IN_PROGRESS ] || break
    sleep 5
  done
  if [ "$detection" = CHECK_FAILED ]; then
    # Not a drift: the check itself couldn't run (usually a missing read permission, shown above).
    echo "::warning title=Drift check failed::Couldn't read the drift result for $stack ($region); see the error above."
    status=1
    continue
  fi
  echo "$stack ($region): $detection $drift"
  if [ "$detection" = DETECTION_FAILED ]; then
    # CloudFormation couldn't read some resources (usually a missing read permission); that is not drift.
    echo "  $reason"
    echo "::warning title=Drift check failed::Couldn't check every resource of $stack ($region); see the reason above."
    status=1
    continue
  fi
  if [ "$drift" != IN_SYNC ] || [ "$detection" != DETECTION_COMPLETE ]; then
    [ "$detection" = DETECTION_COMPLETE ] || echo "  $reason"
    aws cloudformation describe-stack-resource-drifts --region "$region" --stack-name "$stack" \
      --stack-resource-drift-status-filters MODIFIED DELETED \
      --query 'StackResourceDrifts[].[LogicalResourceId,StackResourceDriftStatus,PropertyDifferences[0].PropertyPath]' \
      --output text | sed 's/^/  /'
    echo "::warning title=AWS differs from infra/aws::$stack ($region) was changed outside the templates. Put the change in infra/aws, or redeploy to undo it."
    status=1
  fi
done
exit $status
