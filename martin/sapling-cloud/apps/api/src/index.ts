import {createApp} from './app.js';
import {pool} from './db.js';
const server=createApp().listen(Number(process.env.PORT||4100),()=>console.log('Sapling Cloud API listening'));
process.once('SIGTERM',()=>server.close(()=>{void pool.end();}));
