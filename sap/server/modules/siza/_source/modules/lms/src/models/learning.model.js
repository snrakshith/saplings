import mongoose from 'mongoose';
const schema=new mongoose.Schema({
 organizationId:{type:String,required:true,immutable:true},courseId:{type:mongoose.Schema.Types.ObjectId,required:true,immutable:true},
 learnerId:{type:String,required:true,immutable:true},revision:{type:Number,required:true,immutable:true},
 completed:{type:[String],default:[]},bookmarks:{type:[String],default:[]},resume:{type:String},
 attempts:{type:[mongoose.Schema.Types.Mixed],default:[]},certificate:{type:mongoose.Schema.Types.Mixed,default:null},
 workspaceEvents:{type:[mongoose.Schema.Types.Mixed],default:[],select:false}
},{timestamps:true,optimisticConcurrency:true});
schema.index({organizationId:1,courseId:1,learnerId:1,revision:1},{unique:true});
export const Learning=mongoose.model('Learning',schema);
