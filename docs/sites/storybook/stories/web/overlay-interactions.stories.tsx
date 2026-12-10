import React,{useState} from 'react';
import type {Meta,StoryObj} from '@storybook/react-vite';
import {Button,Modal,Drawer,AlertDialog,Tooltip,Input,ToastProvider,useToast} from '@saplings/murphi-ui';
const meta={title:'Examples/Overlay interactions',tags:['autodocs']} satisfies Meta;
export default meta;
function Notification(){const {showToast}=useToast();return <Button onClick={()=>showToast('Saved','success',1500)}>Notify</Button>;}
export const Nested:StoryObj={render:function Example(){const [open,setOpen]=useState(false);const [drawer,setDrawer]=useState(false);const [confirm,setConfirm]=useState(false);return <ToastProvider><Tooltip title="Open the dialog"><Button onClick={()=>setOpen(true)}>Open</Button></Tooltip><Modal open={open} onClose={()=>setOpen(false)} title="Edit"><Input label="Name"/><Button onClick={()=>setConfirm(true)}>Confirm</Button><Button onClick={()=>setDrawer(true)}>Open drawer</Button><AlertDialog open={confirm} title="Save?" description="Confirm changes" onClose={()=>setConfirm(false)} onConfirm={()=>{}}/><Drawer open={drawer} onClose={()=>setDrawer(false)} aria-label="More"><Button onClick={()=>setDrawer(false)}>Close drawer</Button></Drawer></Modal><Notification/></ToastProvider>;}};
