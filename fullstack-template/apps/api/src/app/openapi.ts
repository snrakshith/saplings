export const openapi = {
  openapi:'3.1.0',info:{title:'Sapling Fullstack API',version:'1.0.0',description:'Example tenant-isolated task API with cookie sessions and CSRF tokens.'},
  servers:[{url:'/api/v1'}],components:{securitySchemes:{cookieAuth:{type:'apiKey',in:'cookie',name:'session'}}},
  paths:{
    '/auth/csrf':{get:{summary:'Issue signed CSRF token',responses:{'200':{description:'CSRF token'}}}},
    '/auth/register':{post:{summary:'Register tenant owner',responses:{'201':{description:'Created'}}}},
    '/auth/login':{post:{summary:'Sign in',responses:{'200':{description:'Authenticated'}}}},
    '/auth/logout':{post:{summary:'Sign out',responses:{'204':{description:'No content'}}}},
    '/auth/me':{get:{summary:'Current session',security:[{cookieAuth:[]}],responses:{'200':{description:'Current user'}}}},
    '/tasks':{get:{summary:'List tenant tasks',security:[{cookieAuth:[]}],responses:{'200':{description:'Paginated task list'}}},post:{summary:'Create task',security:[{cookieAuth:[]}],responses:{'201':{description:'Created'}}}},
    '/tasks/{id}':{patch:{summary:'Update task',security:[{cookieAuth:[]}],parameters:[{in:'path',name:'id',required:true,schema:{type:'string'}}],responses:{'200':{description:'Updated'}}},delete:{summary:'Delete task',security:[{cookieAuth:[]}],parameters:[{in:'path',name:'id',required:true,schema:{type:'string'}}],responses:{'204':{description:'Deleted'}}}},
    '/audit':{get:{summary:'List owner audit events',security:[{cookieAuth:[]}],responses:{'200':{description:'Recent tenant audit events'}}}},
  },
} as const;
