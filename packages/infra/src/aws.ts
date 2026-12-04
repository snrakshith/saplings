import type { InfrastructurePlan, WorkloadInput } from './workload.js';

export interface AwsStateInput {
  project: string;
  environment: WorkloadInput['environment'];
  region: string;
  bucket: string;
  lockTable: string;
  kmsKeyArn: string;
}

/** Existing backend resources only; no credentials, bootstrap or cloud execution. */
export function createAwsStatePlan(input: AwsStateInput): InfrastructurePlan {
  if (!input || typeof input !== 'object') throw Error('Invalid state configuration');
  const { project, environment, region, bucket, lockTable, kmsKeyArn } = input;
  if (
    typeof project !== 'string' ||
    !/^[a-z][a-z0-9-]{1,61}[a-z0-9]$/.test(project) ||
    !['development', 'staging', 'production'].includes(environment) ||
    typeof region !== 'string' ||
    !/^[a-z]{2}(?:-[a-z]+)+-[0-9]$/.test(region) ||
    typeof bucket !== 'string' ||
    !/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(bucket) ||
    typeof lockTable !== 'string' ||
    !/^[a-zA-Z0-9_.-]{3,255}$/.test(lockTable) ||
    typeof kmsKeyArn !== 'string' ||
    !/^arn:aws(?:-us-gov|-cn)?:kms:[a-z0-9-]+:[0-9]{12}:key\/[a-zA-Z0-9-]+$/.test(kmsKeyArn) ||
    kmsKeyArn.split(':')[3] !== region
  )
    throw Error('Invalid AWS backend configuration');
  const config = {
    bucket,
    key: project + '/' + environment + '/terraform.tfstate',
    region,
    encrypt: true,
    kms_key_id: kmsKeyArn,
    dynamodb_table: lockTable,
  };
  return {
    files: [
      {
        path: 'backend.hcl',
        content:
          Object.entries(config)
            .map(([key, value]) => key + ' = ' + JSON.stringify(value))
            .join('\n') + '\n',
      },
    ],
    commands: [],
    notes: [
      'Requires an existing versioned, private S3 bucket, KMS key and DynamoDB lock table.',
      'Configure an empty s3 backend block in the root module and review state migration before init.',
      'Use distinct IAM access for each environment; backend key isolation alone is not authorization.',
      'Do not commit state or credentials. No resources are provisioned by this plan.',
    ],
  };
}
