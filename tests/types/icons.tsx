import { House as WebHouse } from '../../packages/icons-web/dist/index.js';
import { Search as NativeSearch } from '../../packages/icons-native/dist/index.js';
import { CircleCheck } from '../../packages/icons-web/dist/icons/circle-check.js';
import nodes from '@saplings/uikit/core/icons/house';
import { House, type IconNode } from '@saplings/uikit/core/icons';

const geometry: readonly IconNode[] = House;
const single: readonly IconNode[] = nodes;

const web = <WebHouse size={32} color="red" aria-label="Home" />;
const native = <NativeSearch size={20} accessibilityLabel="Search" />;
const subpath = <CircleCheck strokeWidth={1.5} />;
// @ts-expect-error icon sizes cannot be arbitrary objects
const invalid = <WebHouse size={{}} />;
void [web, native, subpath, invalid, geometry, single];
