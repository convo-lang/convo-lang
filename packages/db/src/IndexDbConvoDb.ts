import type {
    ConvoDbDriver,
    ConvoDbDriverNextToken,
    ConvoDbDriverPathsResult,
    ConvoNode,
    ConvoNodeEdge,
    ConvoNodeEdgeQuery,
    ConvoNodeEdgeQueryResult,
    ConvoNodeEdgeUpdate,
    ConvoNodeEmbedding,
    ConvoNodeEmbeddingQuery,
    ConvoNodeEmbeddingQueryResult,
    ConvoNodeEmbeddingUpdate,
    ConvoNodeOrderBy,
    ConvoNodeQueryStep,
    ConvoNodeUpdate,
    DeleteConvoNodeEdgeOptions,
    DeleteConvoNodeEmbeddingOptions,
    DeleteConvoNodeOptions,
    InsertConvoNodeEdgeOptions,
    InsertConvoNodeEmbeddingOptions,
    InsertConvoNodeOptions,
    PromiseResultType,
    PromiseResultTypeVoid,
    ResultType,
    ResultTypeError,
    StatusCode,
    UpdateConvoNodeEdgeOptions,
    UpdateConvoNodeEmbeddingOptions,
    UpdateConvoNodeOptions,
} from '@convo-lang/convo-lang';
import { ConvoNodePermissionType } from '@convo-lang/convo-lang';
import { uuid } from '@iyio/common';
import { BaseConvoDb, BaseConvoDbOptions } from './BaseConvoDb.js';
import {
    createJsonQueryPathMatcher,
    doesJsonQueryEdgeMatchQuery,
    doesJsonQueryEmbeddingMatchQuery,
    evaluateJsonQueryCondition,
    hasJsonQueryPermission,
    selectJsonQueryChainIdentityEdges,
    selectJsonQueryEdgeDestinationPaths,
    selectJsonQueryKeys,
    sortJsonQueryValues,
} from './json-query.js';

export interface IndexDbConvoDbInf
{
    open(name:string,version?:number):IDBOpenDBRequest;
}

export interface IndexDbConvoDbOptions extends BaseConvoDbOptions
{
    /**
     * Database name to pass to indexedDB.open. Defaults to the dbName option
     * @default dbName
     */
    indexDbName?:string;

    /**
     * Name of store to store nodes in
     * @default "node"
     */
    nodeStore?:string;

    /**
     * Name of store to store edges in
     * @default "edge"
     */
    edgeStore?:string;

    /**
     * Name of store to store embeddings in
     * @default "embedding"
     */
    embeddingStore?:string;

    /**
     * Name of store to store blobs in
     * @default "blob"
     */
    blobStore?:string;

    /**
     * An alternate function to use to create the index db
     */
    openDb?:(name:string,version?:number)=>IDBOpenDBRequest;

    /**
     * An optional delay to add to all accesses to the IndexDbConvoDbInf. This is used to
     * simulate network latency or other performance bottlenecks.
     */
    simulatedDelayMs?:number;
}

export interface IndexDbConvoDbDriverOptions
{
    indexDbName:string;
    nodeStore:string;
    edgeStore:string;
    embeddingStore:string;
    blobStore:string;
    openDb?:(name:string,version?:number)=>IDBOpenDBRequest;
    simulatedDelayMs?:number;
}

interface IndexDbBlobRecord
{
    path:string;
    blob:Blob;
}

export class IndexDbConvoDb extends BaseConvoDb
{
    public readonly indexDbName:string;

    public readonly nodeStore:string;

    public readonly edgeStore:string;

    public readonly embeddingStore:string;

    public readonly blobStore:string;

    public readonly simulatedDelayMs?:number;

    override readonly _driver:ConvoDbDriver;

    private readonly _driverT:IndexDbConvoDbDriver;

    public constructor({
        indexDbName,
        nodeStore='node',
        edgeStore='edge',
        embeddingStore='embedding',
        blobStore='blob',
        openDb,
        simulatedDelayMs,
        ...baseOptions
    }:IndexDbConvoDbOptions){
        super(baseOptions);
        this.indexDbName=indexDbName??baseOptions.name;
        this.nodeStore=nodeStore;
        this.edgeStore=edgeStore;
        this.embeddingStore=embeddingStore;
        this.blobStore=blobStore;
        this.simulatedDelayMs=simulatedDelayMs;
        this._driver=this._driverT=new IndexDbConvoDbDriver({
            indexDbName:this.indexDbName,
            nodeStore,
            edgeStore,
            embeddingStore,
            blobStore,
            openDb,
            simulatedDelayMs,
        });
    }

    protected override async _initAsync():PromiseResultTypeVoid{
        return await this._driverT.initAsync();
    }

    protected override _dispose():void{
        this._driverT.dispose();
    }
}

export class IndexDbConvoDbDriver implements ConvoDbDriver
{
    public readonly indexDbName:string;

    public readonly nodeStore:string;

    public readonly edgeStore:string;

    public readonly embeddingStore:string;

    public readonly blobStore:string;

    public readonly simulatedDelayMs?:number;

    private readonly openDb?:(name:string,version?:number)=>IDBOpenDBRequest;

    private db?:IDBDatabase;

    public constructor({
        indexDbName,
        nodeStore,
        edgeStore,
        embeddingStore,
        blobStore,
        openDb,
        simulatedDelayMs,
    }:IndexDbConvoDbDriverOptions){
        this.indexDbName=indexDbName;
        this.nodeStore=nodeStore;
        this.edgeStore=edgeStore;
        this.embeddingStore=embeddingStore;
        this.blobStore=blobStore;
        this.openDb=openDb;
        this.simulatedDelayMs=simulatedDelayMs;
    }

    public async initAsync():PromiseResultTypeVoid{
        try{
            await this._delayAsync();

            const request=(
                this.openDb?
                    this.openDb(this.indexDbName,1)
                :
                    indexedDB.open(this.indexDbName,1)
            );

            request.onupgradeneeded=()=>{
                const db=request.result;
                this._createStores(db);
            };

            this.db=await requestToPromise(request);
            return successVoid();
        }catch(ex){
            return errorResult(ex);
        }
    }

    public dispose():void{
        this.db?.close();
        this.db=undefined;
    }

    public async openBlobAsync(path:string):PromiseResultType<ReadableStream>{
        try{
            const record=await this._getByKey<IndexDbBlobRecord>(this.blobStore,path);
            if(!record){
                return error('Blob not found',404);
            }

            return success(record.blob.stream());
        }catch(ex){
            return errorResult(ex);
        }
    }

    public async writeBlobAsync(path:string,blob:string|Blob|ReadableStream|null):PromiseResultTypeVoid{
        try{
            if(blob===null){
                await this._deleteByKey(this.blobStore,path);
            }else{
                const blobValue=(
                    typeof blob==='string'?
                        new Blob([blob])
                    :blob instanceof Blob?
                        blob
                    :
                        await new Response(blob).blob()
                );
                await this._put(this.blobStore,{path,blob:blobValue});
            }
            return successVoid();
        }catch(ex){
            return errorResult(ex);
        }
    }

    public async hasBlobAsync(path:string):PromiseResultType<boolean>{
        try{
            return success(await this._getByKey<IndexDbBlobRecord>(this.blobStore,path)!==undefined);
        }catch(ex){
            return errorResult(ex);
        }
    }

    public async selectEdgesByPathsAsync(
        keys:(keyof ConvoNodeEdge)[]|'*',
        fromPathsIn:string[],
        toPathsIn:string[],
        hasGrant:boolean
    ):PromiseResultType<Partial<ConvoNodeEdge>[]>{
        try{
            const fromSet=new Set(fromPathsIn);
            const toSet=new Set(toPathsIn);
            const edges=(await this._getAll<ConvoNodeEdge>(this.edgeStore))
                .filter(edge=>
                    fromSet.has(edge.from) &&
                    toSet.has(edge.to) &&
                    (
                        !hasGrant ||
                        (
                            edge.grant!==undefined &&
                            edge.grant!==ConvoNodePermissionType.none
                        )
                    )
                )
                .map(edge=>selectJsonQueryKeys(edge,keys));

            return success(edges);
        }catch(ex){
            return errorResult(ex);
        }
    }

    public async selectChainIdentityEdgesAsync(
        keys:(keyof ConvoNodeEdge)[]|'*',
        fromPathsIn:string[]
    ):PromiseResultType<Partial<ConvoNodeEdge>[]>{
        try{
            return success(selectJsonQueryChainIdentityEdges(await this._getAll<ConvoNodeEdge>(this.edgeStore),keys,fromPathsIn));
        }catch(ex){
            return errorResult(ex);
        }
    }

    public async selectNodesByPathsAsync(
        keys:(keyof ConvoNode)[]|'*',
        paths:string[],
        orderBy:ConvoNodeOrderBy[]
    ):PromiseResultType<Partial<ConvoNode>[]>{
        try{
            const pathSet=new Set(paths);
            const nodes=(await this._getAll<ConvoNode>(this.nodeStore))
                .filter(node=>pathSet.has(node.path));

            sortJsonQueryValues(nodes,orderBy,{
                pathOrder:paths,
                getPath:node=>node.path,
                nullsLast:true,
            });

            return success(nodes.map(node=>selectJsonQueryKeys(node,keys)));
        }catch(ex){
            return errorResult(ex);
        }
    }

    public async selectNodePathsForPathAsync(
        step:Required<Pick<ConvoNodeQueryStep,'path'>>,
        currentNodePaths:string[]|null,
        orderBy:ConvoNodeOrderBy[],
        limit:number,
        offset:number,
        nextToken:string|undefined
    ):PromiseResultType<ConvoDbDriverPathsResult>{
        try{
            const nodes=await this._selectCandidateNodesAsync(currentNodePaths);
            const matchPath=createJsonQueryPathMatcher(step.path);
            const filtered=nodes.filter(node=>matchPath(node.path));
            return success(pathsResult(filtered,orderBy,limit,offset,nextToken));
        }catch(ex){
            return errorResult(ex);
        }
    }

    public async selectNodePathsForConditionAsync(
        step:Required<Pick<ConvoNodeQueryStep,'condition'>>,
        currentNodePaths:string[]|null,
        orderBy:ConvoNodeOrderBy[],
        limit:number,
        offset:number,
        nextToken:string|undefined
    ):PromiseResultType<ConvoDbDriverPathsResult>{
        try{
            const nodes=await this._selectCandidateNodesAsync(currentNodePaths);
            const filtered=nodes.filter(node=>evaluateJsonQueryCondition(node,step.condition));
            return success(pathsResult(filtered,orderBy,limit,offset,nextToken));
        }catch(ex){
            return errorResult(ex);
        }
    }

    public async selectNodePathsForPermissionAsync(
        step:Required<Pick<ConvoNodeQueryStep,'permissionFrom'|'permissionRequired'>>,
        currentNodePaths:string[]|null,
        orderBy:ConvoNodeOrderBy[],
        limit:number,
        offset:number,
        nextToken:string|undefined
    ):PromiseResultType<ConvoDbDriverPathsResult>{
        try{
            const nodes=await this._selectCandidateNodesAsync(currentNodePaths);
            const edges=await this._getAll<ConvoNodeEdge>(this.edgeStore);
            const filtered=nodes.filter(node=>hasJsonQueryPermission(edges,step.permissionFrom,node.path,step.permissionRequired));
            return success(pathsResult(filtered,orderBy,limit,offset,nextToken));
        }catch(ex){
            return errorResult(ex);
        }
    }

    public async selectNodePathsForEmbeddingAsync(
        step:Required<Pick<ConvoNodeQueryStep,'embedding'>>,
        currentNodePaths:string[]|null,
        orderBy:ConvoNodeOrderBy[],
        limit:number,
        offset:number,
        nextToken:string|undefined
    ):PromiseResultType<ConvoDbDriverPathsResult>{
        try{
            const pathSet=currentNodePaths?new Set(currentNodePaths):null;
            const embeddings=(await this._getAll<ConvoNodeEmbedding>(this.embeddingStore))
                .filter(embedding=>
                    (!pathSet || pathSet.has(embedding.path)) &&
                    doesJsonQueryEmbeddingMatchQuery(embedding,step.embedding)
                );

            const matchingPathSet=new Set(embeddings.map(embedding=>embedding.path));
            const nodes=(await this._getAll<ConvoNode>(this.nodeStore))
                .filter(node=>matchingPathSet.has(node.path));

            return success(pathsResult(nodes,orderBy,limit,offset,nextToken));
        }catch(ex){
            return errorResult(ex);
        }
    }

    public async selectEdgeNodePathsForConditionAsync(
        step:Required<Pick<ConvoNodeQueryStep,'edge'|'edgeDirection'>>&Pick<ConvoNodeQueryStep,'edgeLimit'>,
        currentNodePaths:string[]|null,
        orderBy:ConvoNodeOrderBy[],
        limit:number,
        offset:number,
        nextToken:string|undefined
    ):PromiseResultType<ConvoDbDriverPathsResult>{
        try{
            const edges=await this._getAll<ConvoNodeEdge>(this.edgeStore);
            const destinationPaths=selectJsonQueryEdgeDestinationPaths(edges,step,currentNodePaths);
            const nodes=await this._selectCandidateNodesAsync(destinationPaths);
            return success(pathsResult(nodes,orderBy,limit,offset,nextToken));
        }catch(ex){
            return errorResult(ex);
        }
    }

    public async insertNodeAsync(
        node:ConvoNode,
        options:Omit<InsertConvoNodeOptions,'permissionFrom'>|undefined
    ):PromiseResultType<ConvoNode>{
        void options;
        try{
            await this._add(this.nodeStore,node);
            return success(node);
        }catch(ex){
            return errorResult(ex);
        }
    }

    public async updateNodeAsync(
        node:ConvoNodeUpdate,
        options:Omit<UpdateConvoNodeOptions,'permissionFrom'|'mergeData'>|undefined
    ):PromiseResultTypeVoid{
        void options;
        try{
            const current=await this._getByKey<ConvoNode>(this.nodeStore,node.path);
            if(!current){
                return error('Node not found',404);
            }

            applyNullableUpdate(current,node,'displayName');
            applyNullableUpdate(current,node,'modified');
            applyNullableUpdate(current,node,'description');
            applyNullableUpdate(current,node,'instructions');
            applyNullableUpdate(current,node,'chainIdentity');

            if(node.data!==undefined){
                current.data=node.data??{};
            }

            await this._put(this.nodeStore,current);
            return successVoid();
        }catch(ex){
            return errorResult(ex);
        }
    }

    public async deleteNodeAsync(
        path:string,
        options:Omit<DeleteConvoNodeOptions,'permissionFrom'>|undefined
    ):PromiseResultTypeVoid{
        void options;
        try{
            await this._deleteByKey(this.nodeStore,path);

            const edges=await this._getAll<ConvoNodeEdge>(this.edgeStore);
            await Promise.all(edges
                .filter(edge=>edge.from===path || edge.to===path)
                .map(edge=>this._deleteByKey(this.edgeStore,edge.id))
            );

            const embeddings=await this._getAll<ConvoNodeEmbedding>(this.embeddingStore);
            await Promise.all(embeddings
                .filter(embedding=>embedding.path===path)
                .map(embedding=>this._deleteByKey(this.embeddingStore,embedding.id))
            );

            return successVoid();
        }catch(ex){
            return errorResult(ex);
        }
    }

    public async insertEdgeAsync(
        edge:Omit<ConvoNodeEdge,'id'>,
        options:Omit<InsertConvoNodeEdgeOptions,'permissionFrom'>|undefined
    ):PromiseResultType<ConvoNodeEdge>{
        void options;
        try{
            const insert={...edge,id:uuid()};
            await this._add(this.edgeStore,insert);
            return success(insert);
        }catch(ex){
            return errorResult(ex);
        }
    }

    public async updateEdgeAsync(
        update:ConvoNodeEdgeUpdate,
        options:Omit<UpdateConvoNodeEdgeOptions,'permissionFrom'>|undefined
    ):PromiseResultTypeVoid{
        void options;
        try{
            const current=await this._getByKey<ConvoNodeEdge>(this.edgeStore,update.id);
            if(!current){
                return error('Edge not found',404);
            }

            applyNullableUpdate(current,update,'displayName');
            applyNullableUpdate(current,update,'modified');
            applyNullableUpdate(current,update,'description');
            applyNullableUpdate(current,update,'instructions');
            applyNullableUpdate(current,update,'grant');
            applyNullableUpdate(current,update,'chainIdentity');

            await this._put(this.edgeStore,current);
            return successVoid();
        }catch(ex){
            return errorResult(ex);
        }
    }

    public async deleteEdgeAsync(
        id:string,
        options:Omit<DeleteConvoNodeEdgeOptions,'permissionFrom'>|undefined
    ):PromiseResultTypeVoid{
        void options;
        try{
            await this._deleteByKey(this.edgeStore,id);
            return successVoid();
        }catch(ex){
            return errorResult(ex);
        }
    }

    public async insertEmbeddingAsync(
        embedding:Omit<ConvoNodeEmbedding,'id'>,
        options:Omit<InsertConvoNodeEmbeddingOptions,'permissionFrom'>|undefined
    ):PromiseResultType<ConvoNodeEmbedding>{
        void options;
        try{
            const insert={...embedding,id:uuid()};
            await this._add(this.embeddingStore,insert);
            return success(insert);
        }catch(ex){
            return errorResult(ex);
        }
    }

    public async deleteEmbeddingAsync(
        id:string,
        options:Omit<DeleteConvoNodeEmbeddingOptions,'permissionFrom'>|undefined
    ):PromiseResultTypeVoid{
        void options;
        try{
            await this._deleteByKey(this.embeddingStore,id);
            return successVoid();
        }catch(ex){
            return errorResult(ex);
        }
    }

    public async updateEmbeddingAsync(
        update:ConvoNodeEmbeddingUpdate,
        options:Omit<UpdateConvoNodeEmbeddingOptions,'permissionFrom'>|undefined
    ):PromiseResultTypeVoid{
        void options;
        try{
            const current=await this._getByKey<ConvoNodeEmbedding>(this.embeddingStore,update.id);
            if(!current){
                return error('Embedding not found',404);
            }

            applyNullableUpdate(current,update,'modified');
            applyNullableUpdate(current,update,'description');
            applyNullableUpdate(current,update,'instructions');

            await this._put(this.embeddingStore,current);
            return successVoid();
        }catch(ex){
            return errorResult(ex);
        }
    }

    public async queryEdgesAsync(query:ConvoNodeEdgeQuery&ConvoDbDriverNextToken):PromiseResultType<ConvoNodeEdgeQueryResult&ConvoDbDriverNextToken>{
        try{
            const allEdges=await this._getAll<ConvoNodeEdge>(this.edgeStore);
            let edges=allEdges.filter(edge=>
                doesJsonQueryEdgeMatchQuery(edge,query) &&
                (query.permissionFrom===undefined || (
                    hasJsonQueryPermission(allEdges,query.permissionFrom,edge.from,ConvoNodePermissionType.read) &&
                    hasJsonQueryPermission(allEdges,query.permissionFrom,edge.to,ConvoNodePermissionType.read)
                ))
            );

            const total=query.includeTotal?edges.length:undefined;
            const offset=query.offset??0;
            const limit=query.limit??50;
            edges=edges.slice(offset,offset+limit);

            return success({
                edges,
                total,
            });
        }catch(ex){
            return errorResult(ex);
        }
    }

    public async queryEmbeddingsAsync(query:ConvoNodeEmbeddingQuery&ConvoDbDriverNextToken):PromiseResultType<ConvoNodeEmbeddingQueryResult&ConvoDbDriverNextToken>{
        try{
            const allEdges=query.permissionFrom===undefined?[]:await this._getAll<ConvoNodeEdge>(this.edgeStore);
            let embeddings=(await this._getAll<ConvoNodeEmbedding>(this.embeddingStore)).filter(embedding=>
                doesJsonQueryEmbeddingMatchQuery(embedding,query) &&
                (query.permissionFrom===undefined || hasJsonQueryPermission(allEdges,query.permissionFrom,embedding.path,ConvoNodePermissionType.read))
            );

            const total=query.includeTotal?embeddings.length:undefined;
            const offset=query.offset??0;
            const limit=query.limit??50;
            embeddings=embeddings.slice(offset,offset+limit);

            if(!query.includeVector){
                embeddings=embeddings.map(embedding=>{
                    const clone={...embedding};
                    delete clone.vector;
                    return clone;
                });
            }

            return success({
                embeddings,
                total,
            });
        }catch(ex){
            return errorResult(ex);
        }
    }

    private _createStores(db:IDBDatabase):void{
        const createStore=(name:string,keyPath:string)=>{
            if(!db.objectStoreNames.contains(name)){
                db.createObjectStore(name,{keyPath});
            }
        };

        createStore(this.nodeStore,'path');
        createStore(this.edgeStore,'id');
        createStore(this.embeddingStore,'id');
        createStore(this.blobStore,'path');
    }

    private async _selectCandidateNodesAsync(currentNodePaths:string[]|null):Promise<ConvoNode[]>{
        const nodes=await this._getAll<ConvoNode>(this.nodeStore);
        if(!currentNodePaths){
            return nodes;
        }
        const pathSet=new Set(currentNodePaths);
        return nodes.filter(node=>pathSet.has(node.path));
    }

    private _requireDb():IDBDatabase{
        if(!this.db){
            throw new Error('IndexedDB database is not initialized');
        }
        return this.db;
    }

    private async _getAll<T>(storeName:string):Promise<T[]>{
        await this._delayAsync();
        const db=this._requireDb();
        const tx=db.transaction(storeName,'readonly');
        return await requestToPromise<T[]>(tx.objectStore(storeName).getAll());
    }

    private async _getByKey<T>(storeName:string,key:IDBValidKey):Promise<T|undefined>{
        await this._delayAsync();
        const db=this._requireDb();
        const tx=db.transaction(storeName,'readonly');
        return await requestToPromise<T|undefined>(tx.objectStore(storeName).get(key));
    }

    private async _add<T>(storeName:string,value:T):Promise<void>{
        await this._delayAsync();
        const db=this._requireDb();
        const tx=db.transaction(storeName,'readwrite');
        const store=tx.objectStore(storeName);
        await requestToPromise(store.add(value));
        await transactionComplete(tx);
    }

    private async _put<T>(storeName:string,value:T):Promise<void>{
        await this._delayAsync();
        const db=this._requireDb();
        const tx=db.transaction(storeName,'readwrite');
        const store=tx.objectStore(storeName);
        await requestToPromise(store.put(value));
        await transactionComplete(tx);
    }

    private async _deleteByKey(storeName:string,key:IDBValidKey):Promise<void>{
        await this._delayAsync();
        const db=this._requireDb();
        const tx=db.transaction(storeName,'readwrite');
        const store=tx.objectStore(storeName);
        await requestToPromise(store.delete(key));
        await transactionComplete(tx);
    }

    private async _delayAsync():Promise<void>{
        if(!this.simulatedDelayMs){
            return;
        }
        await new Promise<void>(resolve=>setTimeout(resolve,this.simulatedDelayMs));
    }
}

const success=<T>(result:T):ResultType<T>=>({
    success:true,
    result,
});

const successVoid=():PromiseResultTypeVoid extends Promise<infer T>?T:never=>({
    success:true,
});

const error=<T=never>(message:string,statusCode:StatusCode=500):ResultType<T>=>({
    success:false,
    error:message,
    statusCode,
});

const errorResult=<T=never>(ex:any,statusCode:StatusCode=500):ResultTypeError=>{
    if(ex && typeof ex==='object' && 'statusCode' in ex && 'error' in ex){
        return ex;
    }

    return {
        success:false,
        error:ex instanceof Error?ex.message:String(ex),
        statusCode,
    };
};

const requestToPromise=<T>(request:IDBRequest<T>):Promise<T>=>
    new Promise<T>((resolve,reject)=>{
        request.onsuccess=()=>resolve(request.result);
        request.onerror=()=>reject(request.error??new Error('IndexedDB request failed'));
    });

const transactionComplete=(tx:IDBTransaction):Promise<void>=>
    new Promise<void>((resolve,reject)=>{
        tx.oncomplete=()=>resolve();
        tx.onerror=()=>reject(tx.error??new Error('IndexedDB transaction failed'));
        tx.onabort=()=>reject(tx.error??new Error('IndexedDB transaction aborted'));
    });

const pathsResult=(
    nodes:ConvoNode[],
    orderBy:ConvoNodeOrderBy[],
    limit:number,
    offset:number,
    nextToken:string|undefined
):ConvoDbDriverPathsResult=>{
    void nextToken;
    const sorted=[...nodes];
    sortJsonQueryValues(sorted,orderBy.length?orderBy:[{prop:'path'}],{
        getPath:node=>node.path,
        nullsLast:true,
    });

    return {
        paths:sorted.slice(offset,offset+limit).map(node=>node.path),
    };
};

const applyNullableUpdate=<T extends Record<string,any>,U extends Record<string,any>,K extends keyof T&keyof U>(
    target:T,
    update:U,
    key:K
):void=>{
    if(update[key]===undefined){
        return;
    }
    if(update[key]===null){
        delete target[key];
        return;
    }
    target[key]=update[key];
};
