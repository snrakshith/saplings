import mongoose, { Document, Schema } from 'mongoose';

export interface IResponse extends Document {
  organizationId: string;
  workspaceEvents?:unknown[];
  formId: string;
  version:number;requestId:string;fingerprint:string;respondentKey?:string;
  answers: IAnswer[];
  submittedAt: Date;
  userEmail?: string;
}

export interface IAnswer {
  questionId: string;
  value: string | string[] | number;
}

const AnswerSchema = new Schema<IAnswer>({
  questionId: { type: String, required: true },
  value: { type: Schema.Types.Mixed, required: true }
});

const ResponseSchema = new Schema<IResponse>({
  organizationId:{type:String,required:true,index:true},
  workspaceEvents:{type:[Schema.Types.Mixed],default:[],select:false},
  formId: { type: String, required: true },version:{type:Number,required:true},requestId:{type:String,required:true},fingerprint:{type:String,required:true,select:false},respondentKey:{type:String,select:false},
  answers: [AnswerSchema],
  submittedAt: { type: Date, default: Date.now },
  userEmail: { type: String }
});

ResponseSchema.index({organizationId:1,formId:1,submittedAt:-1,_id:-1});
ResponseSchema.index({organizationId:1,formId:1,version:1,submittedAt:-1,_id:-1});
ResponseSchema.index({organizationId:1,formId:1,requestId:1},{unique:true});
ResponseSchema.index({organizationId:1,formId:1,respondentKey:1},{unique:true,partialFilterExpression:{respondentKey:{$type:'string'}}});
export default mongoose.model<IResponse>('Response', ResponseSchema);
