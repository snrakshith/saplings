export function lessonIds(course){
 return (course.chapters??[]).filter(c=>!c.deletedAt).flatMap(c=>(c.sections??[]).filter(s=>s.status==='published'&&!s.deletedAt).map(s=>String(s._id)));
}
export function grade(assessment,answers){
 if(!assessment||!Array.isArray(answers)||answers.length!==assessment.questions.length||answers.some((a,i)=>!Number.isInteger(a)||a<0||a>=assessment.questions[i].options.length))throw Error('Invalid answers');
 const correct=assessment.questions.reduce((n,q,i)=>n+(q.correct===answers[i]?1:0),0);
 const score=Math.round(correct*100/assessment.questions.length);
 return {score,passed:score>=assessment.passPercent};
}
export function learningComplete(course,record){
 const ids=lessonIds(course);
 return ids.length>0&&ids.every(id=>record.completed.includes(id))&&(!course.assessment||record.attempts.some(a=>a.passed));
}
export function publicAssessment(assessment){
 if(!assessment)return null;
 return {title:assessment.title,maxAttempts:assessment.maxAttempts,passPercent:assessment.passPercent,questions:assessment.questions.map(({prompt,options})=>({prompt,options}))};
}
