import React from 'react';
import { IconButton } from './IconButton.js';
export interface ScrollToTopProps {offset:number;threshold?:number;onScrollToTop:()=>void;label?:string;}
export function ScrollToTop({offset,threshold=300,onScrollToTop,label='Scroll to top'}:ScrollToTopProps){return offset>threshold?<IconButton label={label} onPress={onScrollToTop}>↑</IconButton>:null;}
