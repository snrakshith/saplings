import {githubSource} from './github-static-source.js';
import {createOfflineFrameworkRunner} from './offline-framework-runner.js';
import type {StaticBuildRunner} from './website-worker.js';
type Input=Parameters<StaticBuildRunner['build']>[0];
/** Single composition point for bound prebuilt static content and isolated framework builds. */
export function createGithubWebsiteRunner(config:Parameters<typeof githubSource>[0]&{binary:string;image:string;authorize(input:Input):Promise<boolean>}):StaticBuildRunner{
 const source=githubSource(config),framework=createOfflineFrameworkRunner({binary:config.binary,image:config.image,checkout:source.checkout,authorize:config.authorize});
 return {async build(input){
  if(input.signal.aborted||!await config.authorize(input))throw Error('Source authorization denied.');
  return input.release.plan.framework==='static'?source.runner.build(input):framework.build(input);
 }};
}
