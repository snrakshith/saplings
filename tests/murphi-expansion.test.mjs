import { test } from 'vitest';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import * as web from '@saplings/murphi-ui';
const names=["Grid","IconButton","Skeleton","EmptyState","FormControl","Popover","Menu","Pagination","ScrollToTop","MultiSelect","DatePicker","DateRangePicker","TimePicker","FileInput","NumberInput","PasswordInput","PinInput","Stepper","RadialProgress","AspectRatio"];
const render=(node)=>renderToStaticMarkup(React.createElement(web.MurphiThemeProvider,null,node));
test('expansion exports and individual web/native stories exist',()=>{
  for(const name of names){
    assert.equal(typeof web[name],'function',name);
    for(const platform of ['web','app'])assert.ok(fs.existsSync(new URL('../docs/sites/storybook/stories/'+platform+'/expansion-'+name.toLowerCase()+'.stories.tsx',import.meta.url)),name);
  }
});
test('button loading blocks interaction and preserves custom content',()=>{
  const html=render(React.createElement(web.Button,{loading:true,loadingContent:'Saving'},'Save'));
  assert.match(html,/disabled/);assert.match(html,/aria-busy="true"/);assert.match(html,/Saving/);
});
test('form controls connect labels and errors on server render',()=>{
  const html=render(React.createElement(web.FormControl,{label:'Email',id:'email',error:'Required'},field=>React.createElement('input',field)));
  assert.match(html,/for="email"/);assert.match(html,/aria-describedby="email-help"/);assert.match(html,/aria-invalid="true"/);
});
test('pagination clamps page and disables boundary action',()=>{
  const html=render(React.createElement(web.Pagination,{page:99,pageCount:3,onChange:()=>{}}));
  assert.match(html,/Page 3 of 3/);assert.match(html,/disabled/);
});
test('radial progress bounds value and SSR does not access browser globals',()=>{
  const html=render(React.createElement(web.RadialProgress,{value:120}));
  assert.match(html,/aria-valuenow="100"/);
  assert.doesNotThrow(()=>render(React.createElement(web.ScrollToTop)));
  assert.doesNotThrow(()=>render(React.createElement(web.ToastProvider,null,'content')));
});
test('checkbox exposes indeterminate semantics',()=>{
  assert.match(render(React.createElement(web.Checkbox,{label:'Select all',indeterminate:true})),/aria-checked="mixed"/);
});
test('old component exports still present',()=>{for(const name of ["Accordion","Alert","AlertDialog","Avatar","Badge","Box","Breadcrumb","Button","Card","Checkbox","ColorShowcase","Command","Container","Divider","Drawer","Feedback","Input","Kbd","List","Modal","Navbar","Progress","Radio","RadioGroup","Rating","Select","Separator","Sidebar","Slider","Spinner","Stack","Switch","Table","Tabs","Tag","Textarea","Tooltip","Typography","ToastProvider"])assert.ok(web[name],name);});
