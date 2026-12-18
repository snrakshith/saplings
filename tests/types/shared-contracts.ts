import type { ActorContext, Store, NotificationAdapter } from '@saplings/types';
import type { MurphUITheme, ComponentSize, ResponsiveValue } from '@saplings/types/ui';
import type { AsyncState, StorageCodec } from '@saplings/types/hooks';
import type { Result, DeepPartial } from '@saplings/types/utility';
import type { FormSchema, ValidationIssue } from '@saplings/types/forms';
import type { StateStore, AsyncResourceState } from '@saplings/types';
import type { Store as FrontendStore } from '@saplings/types/state';
import type { AsyncState as ResourceState } from '@saplings/types/react';
import type {
  ActorContext as SdkActor,
  Store as SdkStore,
  NotificationAdapter as SdkNotification,
} from '@saplings/sdk';
import type {
  MurphUITheme as UiTheme,
  ComponentSize as UiSize,
  ResponsiveValue as UiResponsive,
} from '@saplings/uikit/core';
import type {
  AsyncState as HookState,
  StorageCodec as HookCodec,
} from '@saplings/uikit/hooks/standard';
import type { Result as UtilsResult, DeepPartial as UtilsPartial } from '@saplings/uikit/utils';
import type {
  FormSchema as ExistingSchema,
  ValidationIssue as ExistingIssue,
} from '../../packages/uikit/dist/forms/index.js';
import type { WorkloadInput, DeploymentRecord } from '@saplings/types/infra';
import type {
  WorkloadInput as ExistingWorkload,
  DeploymentRecord as ExistingRecord,
} from '../../packages/infra/dist/index.js';

type Equal<A, B> =
  (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false;
type Assert<T extends true> = T;
export type SharedContractChecks = [
  Assert<Equal<ActorContext, SdkActor>>,
  Assert<Equal<Store, SdkStore>>,
  Assert<Equal<NotificationAdapter, SdkNotification>>,
  Assert<Equal<MurphUITheme, UiTheme>>,
  Assert<Equal<ComponentSize, UiSize>>,
  Assert<Equal<ResponsiveValue<number>, UiResponsive<number>>>,
  Assert<Equal<AsyncState<string>, HookState<string>>>,
  Assert<Equal<StorageCodec<string>, HookCodec<string>>>,
  Assert<Equal<Result<number>, UtilsResult<number>>>,
  Assert<
    Equal<DeepPartial<{ nested: { value: number } }>, UtilsPartial<{ nested: { value: number } }>>
  >,
  Assert<Equal<FormSchema<{ name: string }>, ExistingSchema<{ name: string }>>>,
  Assert<Equal<ValidationIssue, ExistingIssue>>,
  Assert<Equal<StateStore<number>, FrontendStore<number>>>,
  Assert<Equal<AsyncResourceState<number>, ResourceState<number>>>,
  Assert<Equal<WorkloadInput, ExistingWorkload>>,
  Assert<Equal<DeploymentRecord, ExistingRecord>>,
];
