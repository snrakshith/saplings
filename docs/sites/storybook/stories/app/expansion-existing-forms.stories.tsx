import React,{useState} from 'react';
import type {Meta,StoryObj} from '@storybook/react-vite';
import {Button,Input,Textarea,Select,Checkbox,RadioGroup,Stack,Typography} from '@saplings/murph-appui';
const meta={title:'Expansion/Existing forms',tags:['autodocs']} satisfies Meta;
export default meta;
export const Controls:StoryObj={render:function Example(){const [value,setValue]=useState('hello');const [selected,setSelected]=useState('a');return <Stack gap={2}><Button startIcon={<Typography>+</Typography>} endIcon={<Typography>→</Typography>}>Create</Button><Button loading loadingContent="Saving">Save</Button><Input label="Name" value={value} showCount maxLength={20} onChangeText={setValue} onClear={()=>setValue('')}/><Textarea label="Notes" showCount/><Select label="Team" searchable value={selected} onChange={setSelected} options={[{value:'a',label:'Alpha'},{value:'b',label:'Beta'}]}/><Checkbox label="Partial selection" checked={false} indeterminate/><RadioGroup label="Team" error="Choose a team" value={selected} onChange={setSelected} options={[{value:'a',label:'Alpha'},{value:'b',label:'Beta'}]}/></Stack>;}};
