export function batch13RepositoryFixture() {
  return {async resolve(project,component,commit){
    if(!/^[a-f0-9]{40}$/.test(commit))throw Error('Invalid mock commit');
    return {id:'123456789',name:'fixture/'+component};
  },verify(){return false;}};
}
