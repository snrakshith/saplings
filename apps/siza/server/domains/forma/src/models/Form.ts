import mongoose, { Document, Schema } from 'mongoose';

export interface IForm extends Document {
  organizationId: string;
  ownerId:string;
  archived?:boolean;
  revision:number;
  publication?:{version:number;draft:unknown};
  publicationHistory?:{version:number;draft:unknown}[];
  workspaceEvents?:unknown[];
  title: string;
  description?: string;
  questions: IQuestion[];
  settings: {
    isPublished: boolean;
    allowMultipleResponses: boolean;
    collectEmail: boolean;
    showProgressBar: boolean;
    accessMode?:'public'|'private'|'embed';consentQuestionId?:string|null;opensAt?:string|null;closesAt?:string|null;
  };
  createdAt: Date;
  updatedAt: Date;
}

export interface IQuestion {
  id: string;
  type: 'text' | 'textarea' | 'email' | 'number' | 'select' | 'radio' | 'checkbox' | 'rating' | 'date';
  title: string;
  description?: string;
  required: boolean;
  options?: string[]; // For select, radio, checkbox
  placeholder?: string;
  min?: number; // For number, rating
  max?: number; // For number, rating
  section?:string;
  visibleIf?:{questionId:string;equals:string|number};
  step?: number; // For number
}

const QuestionSchema = new Schema<IQuestion>({
  id: { type: String, required: true },
  type: { type: String, required: true, enum: ['text', 'textarea', 'email', 'number', 'select', 'radio', 'checkbox', 'rating', 'date'] },
  title: { type: String, required: true },
  description: { type: String },
  required: { type: Boolean, default: false },
  options: [{ type: String }],
  placeholder: { type: String },
  min: { type: Number },
  max: { type: Number },
  section:{type:String},visibleIf:{type:Schema.Types.Mixed},
  step: { type: Number }
});

const FormSchema = new Schema<IForm>({
  organizationId:{type:String,required:true,index:true},
  ownerId:{type:String,required:true,immutable:true},
  revision:{type:Number,default:1},publication:{type:Schema.Types.Mixed},
  publicationHistory:{type:[Schema.Types.Mixed],default:[],select:false},
  archived:{type:Boolean,default:false,index:true},
  workspaceEvents:{type:[Schema.Types.Mixed],default:[],select:false},
  title: { type: String, required: true },
  description: { type: String },
  questions: [QuestionSchema],
  settings: {
    isPublished: { type: Boolean, default: false },
    allowMultipleResponses: { type: Boolean, default: true },
    collectEmail: { type: Boolean, default: false },
    showProgressBar: { type: Boolean, default: true },accessMode:{type:String,default:'public'},consentQuestionId:{type:String},opensAt:{type:String},closesAt:{type:String}
  }
}, {
  timestamps: true
});

export default mongoose.model<IForm>('Form', FormSchema);
