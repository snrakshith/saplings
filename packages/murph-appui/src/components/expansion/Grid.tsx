import React from 'react';
import { View } from 'react-native';
import { useAppTheme } from '../../core/theme.js';
import { spacingPx } from '@saplings/ui-core';
export interface GridProps { columns?:number; gap?:number;children?:React.ReactNode; }
export function Grid({columns=2,gap=2,children}:GridProps){const {theme}=useAppTheme();const n=Math.max(1,Math.min(24,Math.floor(columns)||1));const items=React.Children.toArray(children);const rows=Array.from({length:Math.ceil(items.length/n)},(_,i)=>items.slice(i*n,(i+1)*n));return <View style={{gap:spacingPx(gap,theme.density)}}>{rows.map((row,i)=><View key={i} style={{flexDirection:'row',gap:spacingPx(gap,theme.density)}}>{row.map((child,j)=><View key={j} style={{flex:1}}>{child}</View>)}{Array.from({length:n-row.length},(_,j)=><View key={'empty'+j} style={{flex:1}}/>)}</View>)}</View>;}
