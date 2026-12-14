export function grade(assessment:{questions:{options:string[];correct:number}[];passPercent:number},answers:number[]):{score:number;passed:boolean};

export function lessonIds(course:{chapters:{sections:{_id:string;status:string}[]}[]}):string[];
export function learningComplete(course:{chapters:{sections:{_id:string;status:string}[]}[];assessment?:unknown},record:{completed:string[];attempts:{passed:boolean}[]}):boolean;
