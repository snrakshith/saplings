import {useMemo} from 'react';
import {createPulseClient} from '../../../shared/pulse-client.ts';
/** Use only a scoped ingestion key; do not embed SAP administrative credentials in a browser. */
export function usePulseClient(baseUrl:string,key:string){return useMemo(()=>createPulseClient({baseUrl,key}),[baseUrl,key]);}
