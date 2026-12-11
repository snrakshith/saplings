import {useEffect,useState,useCallback} from 'react';
import {useParams} from 'react-router-dom';
import {useLms} from '../context/LmsContext.jsx';
import {CourseApi} from '../lib/api.js';
export const useCourse=()=>{
 const {courseId}=useParams();
 const {state:{courses}}=useLms();
 const [remote,setRemote]=useState(null),[isLoading,setLoading]=useState(true),[error,setError]=useState(null),[revision,setRevision]=useState(0);
 const refresh=useCallback(()=>setRevision(x=>x+1),[]);
 const cached=courses.find(x=>x._id===courseId);
 useEffect(()=>{
  const controller=new AbortController();setLoading(true);setRemote(null);setError(null);
  CourseApi.get(courseId,{signal:controller.signal}).then(value=>{if(!controller.signal.aborted)setRemote(value);}).catch(e=>{if(!controller.signal.aborted)setError(e.message);}).finally(()=>{if(!controller.signal.aborted)setLoading(false);});
  return ()=>controller.abort();
 },[courseId,revision,cached]);
 return {courseId,course:remote?._id===courseId?remote:undefined,isLoading,error,refresh};
};
