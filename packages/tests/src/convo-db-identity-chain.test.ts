import { ConvoDb, ConvoDbInstanceMap, ConvoIdentityCollection, ConvoNode, ConvoNodePermissionType, PromiseResultType, ResultType, ResultTypeVoid } from "@convo-lang/convo-lang";
import { BunSqliteConvoDb } from "@convo-lang/db-bun/BunSqliteConvoDb.js";
import { InMemoryConvoDb } from "@convo-lang/db/InMemoryConvoDb.js";
import { getConvoHonoRoutes } from "@convo-lang/hono";
import { uuid } from "@iyio/common";
import { Database } from "bun:sqlite";
import { describe, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { createTestDb, DbType } from "./createTestDb.js";

const dbTypes:DbType[]=['mem','fs','local-storage','index-db','bun-sqlite'];

const expectSuccess=async <T>(promise:PromiseResultType<T>):Promise<T>=>{
    const r=await promise;
    if(!r.success){
        console.error(r.error);
    }
    expect(r.success).toBe(true);
    if(!r.success){
        throw new Error(r.error);
    }
    return r.result;
}

const expectVoidSuccess=async (promise:Promise<ResultTypeVoid>):Promise<void>=>{
    const r=await promise;
    if(!r.success){
        console.error(r.error);
    }
    expect(r.success).toBe(true);
}

const expectFailure=async (promise:Promise<ResultTypeVoid|ResultType<any>>,statusCode:number)=>{
    const r=await promise;
    expect(r.success).toBe(false);
    if(r.success){
        throw new Error('Expected failure');
    }
    expect(r.statusCode as number).toBe(statusCode);
}

const createNode=(path:string,type='doc',chainIdentity?:boolean):ConvoNode=>({
    path,
    type,
    data:{value:path},
    ...(chainIdentity===undefined?{}:{chainIdentity}),
});

const insertNodesAsync=async (db:ConvoDb,nodes:ConvoNode[]):Promise<void>=>{
    for(const node of nodes){
        await expectSuccess(db.insertNodeAsync(node));
    }
}

const grantAsync=async (db:ConvoDb,from:string,to:string,grant:ConvoNodePermissionType)=>{
    return await expectSuccess(db.insertEdgeAsync({from,to,type:'grant',grant}));
}

const chainAsync=async (db:ConvoDb,from:string,to:string,grant:ConvoNodePermissionType|undefined)=>{
    return await expectSuccess(db.insertEdgeAsync({from,to,type:'member',chainIdentity:true,grant}));
}

const queryPathsAsync=async (promise:PromiseResultType<{nodes:{path:string}[]}>):Promise<string[]>=>{
    const r=await expectSuccess(promise);
    return r.nodes.map(n=>n.path).sort();
}

const withDbAsync=async (type:DbType,fn:(db:ConvoDb)=>Promise<void>)=>{
    const db=createTestDb(type) as ConvoDb;
    try{
        await fn(db);
    }finally{
        db.dispose();
    }
}

interface ChainSetupOptions
{
    edgeChain?:boolean;
    nodeChain?:boolean;
    chainGrant?:ConvoNodePermissionType;
    roleGrant?:ConvoNodePermissionType;

    /**
     * If true the chain edge is created without a grant
     */
    noChainGrant?:boolean;
}

/**
 * Creates `/usr/kev -> /roles/editor -> /canvas/marketing`
 */
const setupChainAsync=async (db:ConvoDb,{
    edgeChain=true,
    nodeChain=true,
    chainGrant=ConvoNodePermissionType.readWrite,
    roleGrant=ConvoNodePermissionType.readWrite,
    noChainGrant=false,
}:ChainSetupOptions={})=>{
    await insertNodesAsync(db,[
        createNode('/usr/kev','user'),
        createNode('/roles/editor','role',nodeChain),
        createNode('/canvas/marketing'),
        createNode('/canvas/secret'),
    ]);
    await expectSuccess(db.insertEdgeAsync({
        from:'/usr/kev',
        to:'/roles/editor',
        type:'member',
        chainIdentity:edgeChain,
        grant:noChainGrant?undefined:chainGrant,
    }));
    await grantAsync(db,'/roles/editor','/canvas/marketing',roleGrant);
}

/**
 * Identity collection describing `/usr/kev -> /roles/editor -> /canvas/marketing`
 */
const createKevCollection=():ConvoIdentityCollection=>({
    nodes:[{path:'/roles/editor',chainIdentity:true}],
    edges:[
        {from:'/usr/kev',to:'/roles/editor',chainIdentity:true,grant:ConvoNodePermissionType.readWrite},
        {from:'/roles/editor',to:'/canvas/marketing',grant:ConvoNodePermissionType.readWrite},
    ],
});

/**
 * Inserts the nodes stored in the database when using `createKevCollection`
 */
const setupCollectionNodesAsync=(db:ConvoDb)=>insertNodesAsync(db,[
    createNode('/usr/kev','user'),
    createNode('/canvas/marketing'),
    createNode('/canvas/secret'),
]);

for(const type of dbTypes){

    describe(`ConvoDb identity chains (${type})`,()=>{

        describe('database chains',()=>{

            test('a user can access nodes granted to a chained role',async ()=>{
                await withDbAsync(type,async db=>{
                    await setupChainAsync(db);

                    await expectVoidSuccess(db.checkNodePermissionAsync('/usr/kev','/canvas/marketing',ConvoNodePermissionType.read));
                    expect(await expectSuccess(db.getNodePermissionAsync('/usr/kev','/canvas/marketing'))).toBe(ConvoNodePermissionType.readWrite);
                    await expectFailure(db.checkNodePermissionAsync('/usr/kev','/canvas/secret',ConvoNodePermissionType.read),401);
                });
            });

            test('chains require chainIdentity on both the edge and the to node',async ()=>{
                await withDbAsync(type,async db=>{
                    await setupChainAsync(db,{edgeChain:false});
                    await expectFailure(db.checkNodePermissionAsync('/usr/kev','/canvas/marketing',ConvoNodePermissionType.read),401);
                });
                await withDbAsync(type,async db=>{
                    await setupChainAsync(db,{nodeChain:false});
                    await expectFailure(db.checkNodePermissionAsync('/usr/kev','/canvas/marketing',ConvoNodePermissionType.read),401);
                });
            });

            test('chain edges without a grant block the chain',async ()=>{
                await withDbAsync(type,async db=>{
                    await setupChainAsync(db,{noChainGrant:true});
                    await expectFailure(db.checkNodePermissionAsync('/usr/kev','/canvas/marketing',ConvoNodePermissionType.read),401);
                });
            });

            test('chain grants restrict following grants using bitwise and',async ()=>{
                await withDbAsync(type,async db=>{
                    await setupChainAsync(db,{
                        chainGrant:ConvoNodePermissionType.read,
                        roleGrant:ConvoNodePermissionType.all,
                    });

                    expect(await expectSuccess(db.getNodePermissionAsync('/usr/kev','/canvas/marketing'))).toBe(ConvoNodePermissionType.read);
                    await expectVoidSuccess(db.checkNodePermissionAsync('/usr/kev','/canvas/marketing',ConvoNodePermissionType.read));
                    await expectFailure(db.checkNodePermissionAsync('/usr/kev','/canvas/marketing',ConvoNodePermissionType.write),401);
                });
            });

            test('chains are recursive and grants apply to descendant paths',async ()=>{
                await withDbAsync(type,async db=>{
                    await insertNodesAsync(db,[
                        createNode('/usr/kev','user'),
                        createNode('/teams/a','team',true),
                        createNode('/roles/editor','role',true),
                        createNode('/canvas'),
                        createNode('/canvas/marketing'),
                        createNode('/canvas/marketing/child'),
                    ]);
                    await chainAsync(db,'/usr/kev','/teams/a',ConvoNodePermissionType.readWrite);
                    await chainAsync(db,'/teams/a','/roles/editor',ConvoNodePermissionType.all);
                    await grantAsync(db,'/roles/editor','/canvas',ConvoNodePermissionType.all);

                    expect(await expectSuccess(db.getNodePermissionAsync('/usr/kev','/canvas/marketing/child'))).toBe(ConvoNodePermissionType.readWrite);
                    await expectFailure(db.checkNodePermissionAsync('/usr/kev','/canvas/marketing/child',ConvoNodePermissionType.execute),401);
                });
            });

            test('cyclic chains terminate',async ()=>{
                await withDbAsync(type,async db=>{
                    await insertNodesAsync(db,[
                        createNode('/a','role',true),
                        createNode('/b','role',true),
                        createNode('/x'),
                    ]);
                    await chainAsync(db,'/a','/b',ConvoNodePermissionType.all);
                    await chainAsync(db,'/b','/a',ConvoNodePermissionType.all);

                    await expectFailure(db.checkNodePermissionAsync('/a','/x',ConvoNodePermissionType.read),401);
                });
            });

            test('queries filter results using chained identities',async ()=>{
                await withDbAsync(type,async db=>{
                    await setupChainAsync(db);

                    expect(await queryPathsAsync(db.queryNodesAsync({
                        steps:[{path:'/canvas/*'}],
                        permissionFrom:'/usr/kev',
                        permissionRequired:ConvoNodePermissionType.read,
                    }))).toEqual(['/canvas/marketing']);

                    expect(await queryPathsAsync(db.queryNodesAsync({
                        steps:[{path:'/canvas/*',permissionFrom:'/usr/kev',permissionRequired:ConvoNodePermissionType.read}],
                    }))).toEqual(['/canvas/marketing']);

                    expect(await queryPathsAsync(db.queryNodesAsync({
                        steps:[{permissionFrom:'/usr/kev',permissionRequired:ConvoNodePermissionType.read}],
                    }))).toEqual(['/canvas/marketing','/roles/editor']);

                    const kev=db.auth.createBoundary('/usr/kev');
                    expect(await queryPathsAsync(kev.queryNodesAsync({steps:[{path:'/canvas/*'}]}))).toEqual(['/canvas/marketing']);
                });
            });

            test('disableDbIdentityChaining skips database chains',async ()=>{
                await withDbAsync(type,async db=>{
                    await setupChainAsync(db);

                    await expectFailure(db.checkNodePermissionAsync(
                        '/usr/kev','/canvas/marketing',ConvoNodePermissionType.read,false,{disableDbIdentityChaining:true}
                    ),401);

                    expect(await queryPathsAsync(db.queryNodesAsync({
                        steps:[{path:'/canvas/*'}],
                        permissionFrom:'/usr/kev',
                        permissionRequired:ConvoNodePermissionType.read,
                        disableDbIdentityChaining:true,
                    }))).toEqual([]);

                    const kev=db.auth.createBoundary('/usr/kev',false,{disableDbIdentityChaining:true});
                    expect(await queryPathsAsync(kev.queryNodesAsync({steps:[{path:'/canvas/*'}]}))).toEqual([]);
                });
            });

            test('chain edges can only pass on identities the caller already holds',async ()=>{
                await withDbAsync(type,async db=>{
                    await setupChainAsync(db);
                    await insertNodesAsync(db,[
                        createNode('/usr/alice','user'),
                        createNode('/usr/kev/delegate','user'),
                    ]);
                    await grantAsync(db,'/usr/alice','/usr/alice',ConvoNodePermissionType.readWrite);
                    await grantAsync(db,'/usr/alice','/roles/editor',ConvoNodePermissionType.read);
                    await grantAsync(db,'/usr/kev','/usr/kev',ConvoNodePermissionType.readWrite);
                    await grantAsync(db,'/usr/kev','/roles/editor',ConvoNodePermissionType.read);

                    const alice=db.auth.createBoundary('/usr/alice');
                    await expectFailure(alice.insertEdgeAsync({
                        from:'/usr/alice',
                        to:'/roles/editor',
                        type:'member',
                        chainIdentity:true,
                        grant:ConvoNodePermissionType.read,
                    }),401);

                    const plain=await expectSuccess(alice.insertEdgeAsync({
                        from:'/usr/alice',
                        to:'/roles/editor',
                        type:'ref',
                        grant:ConvoNodePermissionType.read,
                    }));
                    await expectFailure(alice.updateEdgeAsync({id:plain.id,chainIdentity:true}),401);
                    await expectFailure(db.checkNodePermissionAsync('/usr/alice','/canvas/marketing',ConvoNodePermissionType.read),401);

                    const kev=db.auth.createBoundary('/usr/kev');
                    await expectSuccess(kev.insertEdgeAsync({
                        from:'/usr/kev/delegate',
                        to:'/roles/editor',
                        type:'member',
                        chainIdentity:true,
                        grant:ConvoNodePermissionType.read,
                    }));
                    await expectVoidSuccess(db.checkNodePermissionAsync('/usr/kev/delegate','/canvas/marketing',ConvoNodePermissionType.read));
                });
            });
        });

        describe('identity collections',()=>{

            test('collections build chains without database nodes',async ()=>{
                await withDbAsync(type,async db=>{
                    await setupCollectionNodesAsync(db);
                    const identityCollection=createKevCollection();

                    await expectFailure(db.checkNodePermissionAsync('/usr/kev','/canvas/marketing',ConvoNodePermissionType.read),401);
                    await expectVoidSuccess(db.checkNodePermissionAsync(
                        '/usr/kev','/canvas/marketing',ConvoNodePermissionType.read,false,{identityCollection}
                    ));

                    expect(await queryPathsAsync(db.queryNodesAsync({
                        steps:[{path:'/canvas/*'}],
                        permissionFrom:'/usr/kev',
                        permissionRequired:ConvoNodePermissionType.read,
                        identityCollection,
                    }))).toEqual(['/canvas/marketing']);

                    expect(await queryPathsAsync(db.queryNodesAsync({
                        steps:[{permissionFrom:'/usr/kev',permissionRequired:ConvoNodePermissionType.read}],
                        identityCollection,
                        disableDbIdentityChaining:true,
                    }))).toEqual(['/canvas/marketing']);
                });
            });

            test('collection nodes are never returned in query results',async ()=>{
                await withDbAsync(type,async db=>{
                    await setupCollectionNodesAsync(db);
                    const kev=db.auth.createBoundary('/usr/kev',false,{identityCollection:createKevCollection()});

                    expect(await queryPathsAsync(kev.queryNodesAsync({steps:[{path:'/**'}]}))).toEqual(['/canvas/marketing']);
                    expect(await queryPathsAsync(kev.queryNodesAsync({steps:[{path:'/roles/*'}]}))).toEqual([]);
                });
            });

            test('collection chains do not use database grants',async ()=>{
                await withDbAsync(type,async db=>{
                    await setupCollectionNodesAsync(db);
                    await insertNodesAsync(db,[createNode('/roles/editor','role')]);
                    await grantAsync(db,'/roles/editor','/canvas/secret',ConvoNodePermissionType.read);

                    await expectFailure(db.checkNodePermissionAsync(
                        '/usr/kev','/canvas/secret',ConvoNodePermissionType.read,false,{identityCollection:createKevCollection()}
                    ),401);
                });
            });

            test('boundaries overwrite caller supplied identity collections',async ()=>{
                await withDbAsync(type,async db=>{
                    await setupCollectionNodesAsync(db);
                    const kev=db.auth.createBoundary('/usr/kev');

                    expect(await queryPathsAsync(kev.queryNodesAsync({
                        steps:[{path:'/canvas/*'}],
                        identityCollection:createKevCollection(),
                    }))).toEqual([]);

                    const check=await expectSuccess(kev.executeCommandAsync({
                        checkNodePermission:{
                            fromPath:'/usr/kev',
                            toPath:'/canvas/marketing',
                            type:ConvoNodePermissionType.read,
                            identityCollection:createKevCollection(),
                        },
                    }));
                    expect(check.checkNodePermission).toBe(false);
                });
            });

            test('collection boundaries apply to blobs and writes',async ()=>{
                await withDbAsync(type,async db=>{
                    await setupCollectionNodesAsync(db);
                    await db.writeBlobAsync('/canvas/marketing/file.txt','hello');
                    const kev=db.auth.createBoundary('/usr/kev',false,{identityCollection:createKevCollection()});

                    expect(await expectSuccess(kev.readBlobStringAsync('/canvas/marketing/file.txt'))).toBe('hello');
                    await expectVoidSuccess(kev.updateNodeAsync({path:'/canvas/marketing',data:{value:'updated'}}));
                    await expectFailure(kev.updateNodeAsync({path:'/canvas/secret',data:{value:'denied'}}),401);
                });
            });
        });
    });
}

describe('ConvoDb identity chains SQLite migration',()=>{

    test('existing databases without chainIdentity columns are migrated',async ()=>{
        mkdirSync('./data/sqlite-dbs',{recursive:true});
        const dbPath=`./data/sqlite-dbs/${uuid()}.db`;

        const legacy=new Database(dbPath);
        legacy.run(`CREATE TABLE node (
            path TEXT PRIMARY KEY,
            displayName TEXT,
            name TEXT,
            created TEXT,
            modified TEXT,
            description TEXT,
            instructions TEXT,
            type TEXT NOT NULL,
            data BLOB,
            UNIQUE(path)
        )`);
        legacy.run(`CREATE TABLE edge (
            id TEXT PRIMARY KEY,
            displayName TEXT,
            name TEXT,
            description TEXT,
            created TEXT,
            modified TEXT,
            type TEXT NOT NULL,
            "from" TEXT NOT NULL,
            "to" TEXT NOT NULL,
            instructions TEXT,
            grant INTEGER
        )`);
        legacy.close();

        const db=new BunSqliteConvoDb({name:'default',dbPath});
        try{
            await setupChainAsync(db);
            await expectVoidSuccess(db.checkNodePermissionAsync('/usr/kev','/canvas/marketing',ConvoNodePermissionType.read));

            const role=await expectSuccess(db.getNodeByPathAsync('/roles/editor'));
            expect(role?.chainIdentity).toBe(true);
        }finally{
            db.dispose();
        }
    });
});

describe('Hono db routes identity collections',()=>{

    test('getDbIdentity can return an identity collection',async ()=>{
        const db=new InMemoryConvoDb({name:'test'});
        await setupCollectionNodesAsync(db);

        const routes=getConvoHonoRoutes({
            dbMap:new ConvoDbInstanceMap({dbMap:{test:()=>db}}),
            getDbIdentity:()=>({identityPath:'/usr/kev',identityCollection:createKevCollection()}),
        });

        const res=await routes.request('/db/test/node/query',{
            method:'POST',
            headers:{'Content-Type':'application/json'},
            body:JSON.stringify({steps:[{path:'/canvas/*'}]}),
        });
        expect(res.status).toBe(200);
        const body=await res.json() as {nodes:ConvoNode[]};
        expect(body.nodes.map(n=>n.path)).toEqual(['/canvas/marketing']);
    });

    test('identity paths in identity objects must be normalized',async ()=>{
        const db=new InMemoryConvoDb({name:'test'});
        const routes=getConvoHonoRoutes({
            dbMap:new ConvoDbInstanceMap({dbMap:{test:()=>db}}),
            getDbIdentity:()=>({identityPath:'/usr//kev'}),
        });

        const res=await routes.request('/db/test/node/query',{
            method:'POST',
            headers:{'Content-Type':'application/json'},
            body:JSON.stringify({steps:[{path:'/canvas/*'}]}),
        });
        expect(res.status).toBe(401);
    });
});
