import { ConvoDbInstanceMap, ConvoNode, ConvoNodePermissionType } from "@convo-lang/convo-lang";
import { InMemoryConvoDb } from "@convo-lang/db/InMemoryConvoDb.js";
import { ConvoHonoRoutesOptions, getConvoHonoRoutes } from "@convo-lang/hono";
import { describe, expect, test } from "bun:test";

type Routes=ReturnType<typeof getConvoHonoRoutes>;

const createNode=(path:string,type='doc'):ConvoNode=>({
    path,
    type,
    data:{value:path},
});

const setupDbAsync=async ():Promise<InMemoryConvoDb>=>{
    const db=new InMemoryConvoDb({name:'test'});
    for(const node of [
        createNode('/users/alice','user'),
        createNode('/users/bob','user'),
        createNode('/docs/read-only'),
        createNode('/docs/write'),
        createNode('/docs/bob-only'),
        createNode('/docs/no-access'),
    ]){
        await db.insertNodeAsync(node);
    }
    await db.insertEdgeAsync({from:'/users/alice',to:'/docs/read-only',type:'grant',grant:ConvoNodePermissionType.read});
    await db.insertEdgeAsync({from:'/users/alice',to:'/docs/write',type:'grant',grant:ConvoNodePermissionType.readWrite});
    await db.insertEdgeAsync({from:'/users/bob',to:'/docs/bob-only',type:'grant',grant:ConvoNodePermissionType.all});
    await db.writeBlobAsync('/docs/read-only/file.txt','readable');
    await db.writeBlobAsync('/docs/bob-only/secret.txt','secret');
    return db;
}

const createRoutes=(db:InMemoryConvoDb,options:Omit<ConvoHonoRoutesOptions,'dbMap'>={}):Routes=>{
    return getConvoHonoRoutes({
        ...options,
        dbMap:new ConvoDbInstanceMap({dbMap:{test:()=>db}}),
    });
}

const postJson=(routes:Routes,path:string,body:any)=>{
    return routes.request(path,{
        method:'POST',
        headers:{'Content-Type':'application/json'},
        body:JSON.stringify(body),
    });
}

const queryDocPathsAsync=async (routes:Routes):Promise<string[]>=>{
    const res=await postJson(routes,'/db/test/node/query',{steps:[{path:'/docs/*'}]});
    expect(res.status).toBe(200);
    const body=await res.json() as {nodes:ConvoNode[]};
    return body.nodes.map(n=>n.path).sort();
}

const allDocs=['/docs/bob-only','/docs/no-access','/docs/read-only','/docs/write'];

describe('Hono db routes identity',()=>{

    test('returns 401 when getDbIdentity is not defined',async ()=>{
        const routes=createRoutes(await setupDbAsync());
        const res=await postJson(routes,'/db/test/node/query',{steps:[{path:'/docs/*'}]});
        expect(res.status).toBe(401);
    });

    test('returns 401 when getDbIdentity returns null',async ()=>{
        const routes=createRoutes(await setupDbAsync(),{getDbIdentity:()=>null});
        const res=await postJson(routes,'/db/test/node/query',{steps:[{path:'/docs/*'}]});
        expect(res.status).toBe(401);
    });

    test('returns 401 for non-normalized identity paths',async ()=>{
        const routes=createRoutes(await setupDbAsync(),{getDbIdentity:()=>'/users//alice'});
        const res=await postJson(routes,'/db/test/node/query',{steps:[{path:'/docs/*'}]});
        expect(res.status).toBe(401);
    });

    test('identity paths are scoped by a permission boundary',async ()=>{
        const routes=createRoutes(await setupDbAsync(),{getDbIdentity:()=>'/users/alice'});
        expect(await queryDocPathsAsync(routes)).toEqual(['/docs/read-only','/docs/write']);
    });

    test('unrestricted identities get full access',async ()=>{
        const routes=createRoutes(await setupDbAsync(),{getDbIdentity:()=>({unrestricted:true} as const)});
        expect(await queryDocPathsAsync(routes)).toEqual(allDocs);
    });

    test('disableDbAuth gives full access',async ()=>{
        const routes=createRoutes(await setupDbAsync(),{disableDbAuth:true});
        expect(await queryDocPathsAsync(routes)).toEqual(allDocs);
    });

    test('invalid db names return 404 without creating a db',async ()=>{
        const created:string[]=[];
        const routes=getConvoHonoRoutes({
            disableDbAuth:true,
            dbMap:new ConvoDbInstanceMap({dbMap:{
                '*':(name)=>{
                    created.push(name);
                    return new InMemoryConvoDb({name});
                }
            }}),
        });

        const res=await postJson(routes,'/db/bad..name/node/query',{steps:[{path:'/docs/*'}]});
        expect(res.status).toBe(404);
        expect(created).toEqual([]);
    });

    test('unknown db names return 404',async ()=>{
        const routes=createRoutes(await setupDbAsync(),{disableDbAuth:true});
        const res=await postJson(routes,'/db/missing/node/query',{steps:[{path:'/docs/*'}]});
        expect(res.status).toBe(404);
    });
});

describe('Hono db routes',()=>{

    test('blob routes ignore the permissionFrom query param',async ()=>{
        const routes=createRoutes(await setupDbAsync(),{getDbIdentity:()=>'/users/alice'});

        const allowed=await routes.request('/db/test/blob/docs/read-only/file.txt');
        expect(allowed.status).toBe(200);
        expect(await allowed.text()).toBe('readable');

        const denied=await routes.request('/db/test/blob/docs/bob-only/secret.txt?permissionFrom=%2Fusers%2Fbob');
        expect(denied.status).toBe(401);
    });

    test('GET node returns exact nodes, wildcard results and 404 for unreadable nodes',async ()=>{
        const routes=createRoutes(await setupDbAsync(),{getDbIdentity:()=>'/users/alice'});

        const exact=await routes.request('/db/test/node/docs/read-only');
        expect(exact.status).toBe(200);
        expect((await exact.json() as ConvoNode).path).toBe('/docs/read-only');

        const denied=await routes.request('/db/test/node/docs/bob-only');
        expect(denied.status).toBe(404);

        const wildcard=await routes.request('/db/test/node/docs/*');
        expect(wildcard.status).toBe(200);
        const body=await wildcard.json() as {nodes:ConvoNode[]};
        expect(body.nodes.map(n=>n.path).sort()).toEqual(['/docs/read-only','/docs/write']);
    });

    test('command route rejects driver commands and does not add openBlob to results',async ()=>{
        const routes=createRoutes(await setupDbAsync(),{getDbIdentity:()=>'/users/alice'});

        const driver=await postJson(routes,'/db/test',[{
            driverCmd:{fn:'selectNodesByPathsAsync',args:['*',['/docs/bob-only'],[{prop:'path'}]]},
        }]);
        expect(driver.status).toBe(401);

        const res=await postJson(routes,'/db/test',[{getNodesByPath:{path:'/docs/*'}}]);
        expect(res.status).toBe(200);
        const body=await res.json() as any[];
        expect(body).toHaveLength(1);
        expect(body[0].openBlob).toBeUndefined();
        expect((body[0].getNodesByPath.nodes as ConvoNode[]).map(n=>n.path).sort()).toEqual(['/docs/read-only','/docs/write']);
    });
});
