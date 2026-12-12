export interface Question {
  id: string;
  type: 'text' | 'textarea' | 'email' | 'number' | 'select' | 'radio' | 'checkbox' | 'rating' | 'date';
  title: string;
  description?: string;
  required: boolean;
  options?: string[];
  placeholder?: string;
  min?: number;
  max?: number;
  section?:string;visibleIf?:{questionId:string;equals:string|number};
  step?: number;
}

export interface FormSettings {
  isPublished: boolean;
  allowMultipleResponses: boolean;
  collectEmail: boolean;
  showProgressBar: boolean;
  accessMode?:'public'|'private'|'embed';consentQuestionId?:string|null;opensAt?:string|null;closesAt?:string|null;
}

export interface Form {
  _id: string;
  version?:number;
  title: string;
  description?: string;
  questions: Question[];
  settings: FormSettings;
  createdAt: string;
  updatedAt: string;
}

export interface Answer {
  questionId: string;
  value: string | string[] | number;
}

export interface Response {
  _id: string;
  formId: string;
  version?:number;
  questionLabels?:Record<string,string>;
  answers: Answer[];
  submittedAt: string;
  userEmail?: string;
}

export interface ResponseStats {
  totalResponses: number;
  uniqueResponses: number;
}
