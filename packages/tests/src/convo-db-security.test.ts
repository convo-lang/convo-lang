import { ConvoDb, ConvoNode, ConvoNodePermissionType, PromiseResultType, ResultType, ResultTypeVoid } from "@convo-lang/convo-lang";
import { CancelToken, createPromiseSource } from "@iyio/common";
import { describe, expect, test } from "bun:test";
import { z } from "zod";
import { createTestDb, DbType, TestDbOptions } from "./createTestDb.js";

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
    return r;
}

const createNode=(path:string,type='doc'):ConvoNode=>({
    path,
    type,
    data:{value:path},
});

const insertNodesAsync=async (db:ConvoDb,nodes:ConvoNode[]):Promise<void>=>{
    for(const node of nodes){
        await expectSuccess(db.insertNodeAsync(node));
    }
}

const grantAsync=async (db:ConvoDb,from:string,to:string,grant:ConvoNodePermissionType)=>{
    return await expectSuccess(db.insertEdgeAsync({from,to,type:'grant',grant}));
}

const withDbAsync=async (type:DbType,options:TestDbOptions|undefined,fn:(db:ConvoDb)=>Promise<void>)=>{
    const db=createTestDb(type,options) as ConvoDb;
    try{
        await fn(db);
    }finally{
        db.dispose();
    }
}

const queryPathsAsync=async (promise:PromiseResultType<{nodes:{path:string}[]}>):Promise<string[]>=>{
    const r=await expectSuccess(promise);
    return r.nodes.map(n=>n.path).sort();
}

const echoFunctionNode:ConvoNode={
    path:'/fn/echo',
    type:'function',
    data:{
        isExecutable:true,
        function:{
            format:'javascript',
            effects:'pure',
            main:'const handler=(args)=>({echo:args.value});',
        },
    },
};

/**
 * Replaces the traversal paths of a signed next token while keeping the original signature
 */
const tamperToken=(token:string):string=>{
    const [payload,sig]=token.split('.');
    const value=JSON.parse(Buffer.from(payload??'','base64url').toString('utf8'));
    value.s.paths=['/secrets/auth-secrets'];
    value.s.flushIndex=0;
    return `${Buffer.from(JSON.stringify(value)).toString('base64url')}.${sig}`;
}

const setupBoundaryDbAsync=async (db:ConvoDb)=>{
    await insertNodesAsync(db,[
        createNode('/users/alice','user'),
        createNode('/users/bob','user'),
        createNode('/docs/read-only'),
        createNode('/docs/write'),
        createNode('/docs/bob-only'),
        createNode('/docs/no-access'),
    ]);
    await grantAsync(db,'/users/alice','/docs/read-only',ConvoNodePermissionType.read);
    await grantAsync(db,'/users/alice','/docs/write',ConvoNodePermissionType.readWrite);
    await grantAsync(db,'/users/bob','/docs/bob-only',ConvoNodePermissionType.all);
    return {
        alice:db.auth.createBoundary('/users/alice'),
        bob:db.auth.createBoundary('/users/bob'),
    };
}

for(const type of dbTypes){

    describe(`ConvoDb security (${type})`,()=>{

        describe('execution flags',()=>{

            test('call steps return 403 when functions are disabled',async ()=>{
                await withDbAsync(type,undefined,async db=>{
                    await insertNodesAsync(db,[echoFunctionNode]);
                    await expectFailure(db.queryNodesAsync({
                        steps:[{path:'/fn/echo',call:{args:{value:'a'}}}],
                    }),403);
                });
            });

            test('convo functions return 403 when Convo-Lang execution is disabled',async ()=>{
                await withDbAsync(type,{enableFunctions:true},async db=>{
                    await insertNodesAsync(db,[{
                        path:'/fn/convo',
                        type:'function',
                        data:{
                            isExecutable:true,
                            function:{
                                format:'convo',
                                effects:'pure',
                                main:'> assistant\nhello',
                            },
                        },
                    }]);
                    await expectFailure(db.queryNodesAsync({
                        steps:[{path:'/fn/convo',call:{args:{}}}],
                    }),403);
                });
            });

            test('embedding instructions return 400 when Convo-Lang execution is disabled',async ()=>{
                await withDbAsync(type,undefined,async db=>{
                    await insertNodesAsync(db,[createNode('/emb/a')]);

                    await expectFailure(db.insertEmbeddingAsync({
                        path:'/emb/a',
                        prop:'data',
                        type:'vec',
                        instructions:'> user\nSummarize {{value}}',
                    }),400);

                    const embedding=await expectSuccess(db.insertEmbeddingAsync({
                        path:'/emb/a',
                        prop:'data',
                        type:'vec',
                        vector:[1,2,3],
                    }));

                    await expectFailure(db.updateEmbeddingAsync({
                        id:embedding.id,
                        instructions:'> user\nSummarize {{value}}',
                    }),400);
                });
            });
        });

        describe('next tokens',()=>{

            const pageQuery=(limit:number,nextToken?:string)=>({
                steps:[{path:'/t/*'}],
                limit,
                nextToken,
            });

            const insertPageNodesAsync=(db:ConvoDb)=>insertNodesAsync(db,[
                createNode('/t/a'),
                createNode('/t/b'),
                createNode('/t/c'),
            ]);

            test('tampered tokens are rejected',async ()=>{
                await withDbAsync(type,undefined,async db=>{
                    await insertPageNodesAsync(db);
                    const page=await expectSuccess(db.queryNodesAsync(pageQuery(1)));
                    expect(page.nextToken).toBeString();

                    const r=await expectFailure(db.queryNodesAsync(pageQuery(1,tamperToken(page.nextToken!))),400);
                    expect(r.error).toContain('Invalid nextToken');
                });
            });

            test('tokens can not be used with a different query',async ()=>{
                await withDbAsync(type,undefined,async db=>{
                    await insertPageNodesAsync(db);
                    const page=await expectSuccess(db.queryNodesAsync(pageQuery(1)));

                    const r=await expectFailure(db.queryNodesAsync({
                        steps:[{path:'/t/**'}],
                        limit:1,
                        nextToken:page.nextToken,
                    }),400);
                    expect(r.error).toContain('does not match');
                });
            });

            test('tokens from another instance are rejected unless the secret is shared',async ()=>{
                const a=createTestDb(type) as ConvoDb;
                const b=createTestDb(type) as ConvoDb;
                const sharedA=createTestDb(type,{nextTokenSecret:'shared-secret'}) as ConvoDb;
                const sharedB=createTestDb(type,{nextTokenSecret:'shared-secret'}) as ConvoDb;
                try{
                    await insertPageNodesAsync(a);
                    const page=await expectSuccess(a.queryNodesAsync(pageQuery(1)));
                    await expectFailure(b.queryNodesAsync(pageQuery(1,page.nextToken)),400);

                    await insertPageNodesAsync(sharedA);
                    const sharedPage=await expectSuccess(sharedA.queryNodesAsync(pageQuery(1)));
                    await expectSuccess(sharedB.queryNodesAsync(pageQuery(1,sharedPage.nextToken)));
                }finally{
                    a.dispose();
                    b.dispose();
                    sharedA.dispose();
                    sharedB.dispose();
                }
            });

            test('limit can change between pages',async ()=>{
                await withDbAsync(type,undefined,async db=>{
                    await insertPageNodesAsync(db);
                    const page1=await expectSuccess(db.queryNodesAsync(pageQuery(1)));
                    expect(page1.nodes.map(n=>n.path)).toEqual(['/t/a']);

                    const page2=await expectSuccess(db.queryNodesAsync(pageQuery(2,page1.nextToken)));
                    expect(page2.nodes.map(n=>n.path)).toEqual(['/t/b','/t/c']);
                });
            });
        });

        describe('final permission filter',()=>{

            const setupGraphAsync=async (db:ConvoDb)=>{
                await insertNodesAsync(db,[
                    createNode('/principal','user'),
                    createNode('/f/a'),
                    createNode('/f/b'),
                    createNode('/e/start'),
                    createNode('/e/allowed'),
                    createNode('/e/denied'),
                ]);
                await grantAsync(db,'/principal','/f/a',ConvoNodePermissionType.read);
                await grantAsync(db,'/principal','/e/start',ConvoNodePermissionType.read);
                await grantAsync(db,'/principal','/e/allowed',ConvoNodePermissionType.read);
                await expectSuccess(db.insertEdgeAsync({from:'/e/start',to:'/e/allowed',type:'link'}));
                await expectSuccess(db.insertEdgeAsync({from:'/e/start',to:'/e/denied',type:'link'}));
            }

            test('unreadable nodes are dropped',async ()=>{
                await withDbAsync(type,undefined,async db=>{
                    await setupGraphAsync(db);
                    expect(await queryPathsAsync(db.queryNodesAsync({
                        steps:[{path:'/f/*'}],
                        permissionFrom:'/principal',
                        permissionRequired:ConvoNodePermissionType.read,
                    }))).toEqual(['/f/a']);
                });
            });

            test('nodes reached through edges in the last step are checked',async ()=>{
                await withDbAsync(type,undefined,async db=>{
                    await setupGraphAsync(db);
                    expect(await queryPathsAsync(db.queryNodesAsync({
                        steps:[
                            {path:'/e/start'},
                            {edge:'link',edgeDirection:'forward'},
                        ],
                        permissionFrom:'/principal',
                        permissionRequired:ConvoNodePermissionType.read,
                    }))).toEqual(['/e/allowed']);
                });
            });

            test('returnAllScanned results are checked',async ()=>{
                await withDbAsync(type,undefined,async db=>{
                    await setupGraphAsync(db);
                    expect(await queryPathsAsync(db.queryNodesAsync({
                        steps:[
                            {path:'/e/start'},
                            {edge:'link',edgeDirection:'forward'},
                        ],
                        returnAllScanned:true,
                        permissionFrom:'/principal',
                        permissionRequired:ConvoNodePermissionType.read,
                    }))).toEqual(['/e/allowed','/e/start']);
                });
            });
        });

        describe('grant escalation',()=>{

            test('edges can only grant permissions the caller already holds',async ()=>{
                await withDbAsync(type,undefined,async db=>{
                    await insertNodesAsync(db,[
                        createNode('/users/alice','user'),
                        createNode('/docs/doc'),
                    ]);
                    await grantAsync(db,'/users/alice','/users/alice',ConvoNodePermissionType.readWrite);
                    await grantAsync(db,'/users/alice','/docs/doc',ConvoNodePermissionType.read);
                    const alice=db.auth.createBoundary('/users/alice');

                    await expectFailure(alice.insertEdgeAsync({
                        from:'/users/alice',
                        to:'/docs/doc',
                        type:'grant',
                        grant:ConvoNodePermissionType.all,
                    }),401);

                    await expectSuccess(alice.insertEdgeAsync({
                        from:'/users/alice',
                        to:'/docs/doc',
                        type:'grant',
                        grant:ConvoNodePermissionType.read,
                    }));

                    const ref=await expectSuccess(alice.insertEdgeAsync({
                        from:'/users/alice',
                        to:'/docs/doc',
                        type:'ref',
                    }));

                    await expectFailure(alice.updateEdgeAsync({
                        id:ref.id,
                        grant:ConvoNodePermissionType.all,
                    }),401);

                    await expectVoidSuccess(alice.updateEdgeAsync({
                        id:ref.id,
                        grant:ConvoNodePermissionType.read,
                    }));

                    expect(await expectSuccess(db.getNodePermissionAsync('/users/alice','/docs/doc'))).toBe(ConvoNodePermissionType.read);
                });
            });
        });

        describe('permission boundary',()=>{

            test('driver access is denied and auth can not escape the identity',async ()=>{
                await withDbAsync(type,undefined,async db=>{
                    const {alice}=await setupBoundaryDbAsync(db);

                    const r=await alice._driver.selectNodesByPathsAsync('*',['/docs/bob-only'],[{prop:'path'}]);
                    expect(r.success).toBe(false);
                    if(!r.success){
                        expect(r.statusCode).toBe(401);
                    }

                    const escaped=alice.auth.createBoundary('/users/bob');
                    expect(escaped).toBe(alice);
                    expect(await expectSuccess(escaped.getNodePermissionAsync('/users/bob','/docs/bob-only'))).toBe(ConvoNodePermissionType.none);
                });
            });

            test('blob commands work and are permission checked',async ()=>{
                await withDbAsync(type,undefined,async db=>{
                    const {alice}=await setupBoundaryDbAsync(db);

                    await expectSuccess(alice.executeCommandAsync({writeBlob:{path:'/docs/write/file.txt',blob:'hello'}}));

                    const has=await expectSuccess(alice.executeCommandAsync({hasBlob:{path:'/docs/write/file.txt',permissionFrom:'/users/bob'}}));
                    expect(has.hasBlob).toBe(true);

                    await expectFailure(alice.executeCommandAsync({hasBlob:{path:'/docs/bob-only/file.txt',permissionFrom:'/users/bob'}}),401);
                    await expectFailure(alice.executeCommandAsync({writeBlob:{path:'/docs/read-only/file.txt',blob:'denied'}}),401);
                });
            });

            test('edge and embedding queries are filtered by permission',async ()=>{
                await withDbAsync(type,undefined,async db=>{
                    const {alice}=await setupBoundaryDbAsync(db);

                    await expectSuccess(db.insertEdgeAsync({from:'/docs/read-only',to:'/docs/write',type:'reference',name:'visible'}));
                    await expectSuccess(db.insertEdgeAsync({from:'/docs/read-only',to:'/docs/bob-only',type:'reference',name:'hidden'}));

                    const edges=await expectSuccess(alice.queryEdgesAsync({type:'reference'}));
                    expect(edges.edges.map(e=>e.name)).toEqual(['visible']);

                    const grants=await expectSuccess(alice.queryEdgesAsync({type:'grant'}));
                    expect(grants.edges).toHaveLength(0);

                    await expectSuccess(db.insertEmbeddingAsync({path:'/docs/read-only',prop:'data',type:'vec',name:'visible',vector:[1,2,3]}));
                    await expectSuccess(db.insertEmbeddingAsync({path:'/docs/bob-only',prop:'data',type:'vec',name:'hidden',vector:[1,2,3]}));

                    const embeddings=await expectSuccess(alice.queryEmbeddingsAsync({type:'vec'}));
                    expect(embeddings.embeddings.map(e=>e.name)).toEqual(['visible']);
                });
            });

            test('getNodesByPathAsync and getNodeByPathAsync require only read access',async ()=>{
                await withDbAsync(type,undefined,async db=>{
                    const {alice}=await setupBoundaryDbAsync(db);

                    expect(await queryPathsAsync(alice.getNodesByPathAsync('/docs/*'))).toEqual(['/docs/read-only','/docs/write']);

                    const readOnly=await expectSuccess(alice.getNodeByPathAsync('/docs/read-only'));
                    expect(readOnly?.path).toBe('/docs/read-only');

                    const denied=await expectSuccess(alice.getNodeByPathAsync('/docs/bob-only'));
                    expect(denied).toBeUndefined();

                    const command=await expectSuccess(alice.executeCommandAsync({getNodesByPath:{path:'/docs/*'}}));
                    expect(command.getNodesByPath?.nodes.map(n=>n.path).sort()).toEqual(['/docs/read-only','/docs/write']);
                });
            });

            test('permission commands use the boundary identity as fromPath',async ()=>{
                await withDbAsync(type,undefined,async db=>{
                    const {alice}=await setupBoundaryDbAsync(db);

                    const permission=await expectSuccess(alice.executeCommandAsync({
                        getNodePermission:{fromPath:'/users/bob',toPath:'/docs/bob-only'},
                    }));
                    expect(permission.getNodePermission).toBe(ConvoNodePermissionType.none);

                    const check=await expectSuccess(alice.executeCommandAsync({
                        checkNodePermission:{fromPath:'/users/bob',toPath:'/docs/bob-only',type:ConvoNodePermissionType.read},
                    }));
                    expect(check.checkNodePermission).toBe(false);
                });
            });

            test('callFunctionWithSchemaAsync keeps the boundary identity',async ()=>{
                await withDbAsync(type,{enableFunctions:true},async db=>{
                    await insertNodesAsync(db,[createNode('/users/alice','user'),echoFunctionNode]);
                    const alice=db.auth.createBoundary('/users/alice');
                    const input=z.object({value:z.string()});
                    const output=z.object({value:z.object({echo:z.string()})});

                    const denied=await alice.callFunctionWithSchemaAsync(input,output,'/fn/echo',{value:'a'});
                    expect(denied.success).toBe(false);

                    await grantAsync(db,'/users/alice','/fn/echo',ConvoNodePermissionType.execute);

                    const allowed=await expectSuccess(alice.callFunctionWithSchemaAsync(input,output,'/fn/echo',{value:'a'}));
                    expect(allowed.value.echo).toBe('a');
                });
            });

            test('watch queries work through a boundary and hide unreadable inserts',async ()=>{
                await withDbAsync(type,undefined,async db=>{
                    const {alice}=await setupBoundaryDbAsync(db);

                    const cancel=new CancelToken();
                    cancel.cancelAfter(5000);
                    const started=createPromiseSource<void>();
                    const initial:string[]=[];
                    const inserted:string[]=[];
                    let error:any=null;

                    await Promise.all([
                        (async ()=>{
                            for await(const item of alice.streamNodesAsync({steps:[{path:'/docs/**'}],watch:true},cancel)){
                                switch(item.type){

                                    case 'node':
                                        initial.push(item.node.path);
                                        break;

                                    case 'watch-start':
                                        started.resolve();
                                        break;

                                    case 'node-insert':
                                        inserted.push(item.node.path);
                                        cancel.cancelNow();
                                        break;

                                    case 'error':
                                        error=item;
                                        cancel.cancelNow();
                                        break;
                                }
                            }
                            started.resolve();
                        })(),
                        (async ()=>{
                            await started.promise;
                            if(cancel.isCanceled){
                                return;
                            }
                            await expectSuccess(db.insertNodeAsync(createNode('/docs/hidden-new')));
                            await expectSuccess(alice.insertNodeAsync(createNode('/docs/write/child')));
                        })(),
                    ]);

                    expect(error).toBeNull();
                    expect(initial.sort()).toEqual(['/docs/read-only','/docs/write']);
                    expect(inserted).toEqual(['/docs/write/child']);
                });
            });
        });

        describe('path conditions',()=>{

            test('normalized path conditions work and non-normalized values are rejected',async ()=>{
                await withDbAsync(type,undefined,async db=>{
                    await insertNodesAsync(db,[createNode('/pc/a'),createNode('/pc/b')]);

                    expect(await queryPathsAsync(db.queryNodesAsync({
                        steps:[{path:'/pc/*',condition:{target:'path',op:'=',value:'/pc/a'}}],
                    }))).toEqual(['/pc/a']);

                    await expectFailure(db.queryNodesAsync({
                        steps:[{path:'/pc/*',condition:{target:'path',op:'=',value:'/pc//a'}}],
                    }),400);
                });
            });
        });

        describe('permission path matching',()=>{

            test('underscores and percent signs in grant paths are literal',async ()=>{
                await withDbAsync(type,undefined,async db=>{
                    await insertNodesAsync(db,[
                        createNode('/principal','user'),
                        createNode('/usr/a_b'),
                        createNode('/usr/axb'),
                        createNode('/usr/axb/child'),
                        createNode('/usr/a%c'),
                        createNode('/usr/a%c/child'),
                        createNode('/usr/abc'),
                    ]);
                    await grantAsync(db,'/principal','/usr/a_b',ConvoNodePermissionType.read);
                    await grantAsync(db,'/principal','/usr/a%c',ConvoNodePermissionType.read);

                    expect(await queryPathsAsync(db.queryNodesAsync({
                        steps:[{path:'/usr/**',permissionFrom:'/principal',permissionRequired:ConvoNodePermissionType.read}],
                    }))).toEqual(['/usr/a%c','/usr/a%c/child','/usr/a_b']);

                    await expectFailure(db.checkNodePermissionAsync('/principal','/usr/axb/child',ConvoNodePermissionType.read),401);
                });
            });

            test('root grants apply to all paths',async ()=>{
                await withDbAsync(type,undefined,async db=>{
                    await insertNodesAsync(db,[
                        createNode('/'),
                        createNode('/principal','user'),
                        createNode('/r/a'),
                        createNode('/r/a/b'),
                    ]);
                    await grantAsync(db,'/principal','/',ConvoNodePermissionType.read);

                    await expectVoidSuccess(db.checkNodePermissionAsync('/principal','/r/a/b',ConvoNodePermissionType.read));

                    expect(await queryPathsAsync(db.queryNodesAsync({
                        steps:[{path:'/r/**',permissionFrom:'/principal',permissionRequired:ConvoNodePermissionType.read}],
                    }))).toEqual(['/r/a','/r/a/b']);
                });
            });

            test('grants split across multiple edges are combined',async ()=>{
                await withDbAsync(type,undefined,async db=>{
                    await insertNodesAsync(db,[
                        createNode('/principal','user'),
                        createNode('/split'),
                        createNode('/split/x'),
                        createNode('/split-read-only'),
                    ]);
                    await grantAsync(db,'/principal','/split',ConvoNodePermissionType.read);
                    await grantAsync(db,'/principal','/split/x',ConvoNodePermissionType.write);
                    await grantAsync(db,'/principal','/split-read-only',ConvoNodePermissionType.read);

                    await expectVoidSuccess(db.checkNodePermissionAsync('/principal','/split/x',ConvoNodePermissionType.readWrite));
                    await expectFailure(db.checkNodePermissionAsync('/principal','/split',ConvoNodePermissionType.readWrite),401);

                    expect(await queryPathsAsync(db.queryNodesAsync({
                        steps:[{path:'/**',permissionFrom:'/principal',permissionRequired:ConvoNodePermissionType.readWrite}],
                    }))).toEqual(['/split/x']);
                });
            });

            test('permission filtered paging returns every matching node',async ()=>{
                await withDbAsync(type,undefined,async db=>{
                    await insertNodesAsync(db,[createNode('/principal','user')]);
                    const expected:string[]=[];
                    for(let i=0;i<20;i++){
                        const path=`/pg/n${i.toString().padStart(2,'0')}`;
                        await insertNodesAsync(db,[createNode(path)]);
                        if(i%2===0){
                            await grantAsync(db,'/principal',path,ConvoNodePermissionType.read);
                            expected.push(path);
                        }
                    }

                    expect(await queryPathsAsync(db.queryNodesAsync({
                        steps:[{path:'/pg/*',permissionFrom:'/principal',permissionRequired:ConvoNodePermissionType.read}],
                        readBatchSize:3,
                        limit:100,
                    }))).toEqual(expected);
                });
            });
        });
    });
}
