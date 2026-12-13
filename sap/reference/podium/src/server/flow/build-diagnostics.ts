import type {WebsiteBuildDiagnosticCode} from '../../shared/website-delivery.js';
/** Only fixed diagnostic codes cross the runner boundary; never include command output. */
export class WebsiteBuildFailure extends Error {
 constructor(readonly code:WebsiteBuildDiagnosticCode){super('Website build failed: '+code);this.name='WebsiteBuildFailure';}
}
export function buildCommandFailure(code:unknown){
 switch(code){case 10:return new WebsiteBuildFailure('sandbox-failed');case 11:return new WebsiteBuildFailure('dependencies-failed');case 12:return new WebsiteBuildFailure('compiler-failed');case 13:case 14:return new WebsiteBuildFailure('output-invalid');default:return new WebsiteBuildFailure('runner-failed');}
}
