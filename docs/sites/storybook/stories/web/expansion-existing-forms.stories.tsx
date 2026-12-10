import React,{useState} from 'react';
import type {Meta,StoryObj} from '@storybook/react-vite';
import {Button,Input,Textarea,Select,Checkbox,RadioGroup} from '@saplings/murphi-ui';
const meta={title:'Expansion/Existing forms',tags:['autodocs']} satisfies Meta;
export default meta;
export const Controls:StoryObj={render:function Example(){const [value,setValue]=useState('hello');const [selected,setSelected]=useState('a');return <div style={{display:'grid',gap:12}}><Button startIcon="+" endIcon="→">Create</Button><Button loading loadingContent="Saving">Save</Button><Input label="Name" value={value} showCount maxLength={20} onChange={e=>setValue(e.target.value)} onClear={()=>setValue('')}/><Textarea label="Notes" autoResize showCount minRows={2} maxRows={5}/><Select label="Team" searchable options={[{value:'a',label:'Alpha',group:'Teams'},{value:'b',label:'Beta',group:'Teams'}]}/><Checkbox label="Partial selection" indeterminate/><RadioGroup name="team" label="Team" error="Choose a team" value={selected} onChange={setSelected} options={[{value:'a',label:'Alpha'},{value:'b',label:'Beta'}]}/></div>;}};
