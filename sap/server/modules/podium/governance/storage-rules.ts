import {HttpError} from '../../../app/errors.ts';
const domains=['all','documents','reports','attachments','exports'];
export const contentTypes=new Set(['application/pdf','application/json','text/plain','image/png','image/jpeg']);
export const domainOf = (key:unknown):string => {
  if (
    typeof key !== 'string' ||
    key.length > 512 ||
    !/^[A-Za-z0-9][A-Za-z0-9._/-]*$/.test(key) ||
    key.split('/').some((p) => !p || p === '.' || p === '..') ||
    !key.includes('/') ||
    !domains.slice(1).includes(key.split('/')[0])
  )
    throw new HttpError(400,'invalid_storage_key');
  return key.split('/')[0];
};
