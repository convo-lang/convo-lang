import { CancelToken } from "@iyio/common";
import { ZodType } from "zod";
import { PromiseResultType, PromiseResultTypeVoid, ResultTypeError } from "../result-type.js";
import { applyIdentityToConvoDbCommand, applyIdentityToConvoDbCommands, applyIdentityToConvoDbQuery, applyIdentityToPermission, getConvoIdentityChainOptions } from "./convo-db-lib.js";
import { ConvoDb, ConvoDbCommand, ConvoDbCommandResult, ConvoDbDriver, convoDbDriverFunctions, ConvoIdentityChainOptions, ConvoNode, ConvoNodeEdge, ConvoNodeEdgeQuery, ConvoNodeEdgeQueryResult, ConvoNodeEdgeUpdate, ConvoNodeEmbedding, ConvoNodeEmbeddingQuery, ConvoNodeEmbeddingQueryResult, ConvoNodeEmbeddingUpdate, ConvoNodeKeySelection, ConvoNodePermissionType, ConvoNodeQuery, ConvoNodeQueryKeysToSelection, ConvoNodeQueryResult, ConvoNodeStreamItem, ConvoNodeUpdate, DeleteConvoNodeEdgeOptions, DeleteConvoNodeEmbeddingOptions, DeleteConvoNodeOptions, InsertConvoNodeEdgeOptions, InsertConvoNodeEmbeddingOptions, InsertConvoNodeOptions, UpdateConvoNodeEdgeOptions, UpdateConvoNodeEmbeddingOptions, UpdateConvoNodeOptions } from "./convo-db-types.js";
import { ConvoDbAuthManager } from "./ConvoDbAuthManager.js";

export interface ConvoDbPermissionBoundaryOptions extends ConvoIdentityChainOptions
{
    proxiedDb:ConvoDb;
    identityPath:string;
    auth:ConvoDbAuthManager;
}

/**
 * Creates a driver that rejects all calls. Permission boundaries expose this driver so callers can
 * not bypass permission checks by calling the driver of the proxied database.
 */
const createDeniedDriver=():ConvoDbDriver=>{
    const driver:Record<string,()=>Promise<ResultTypeError>>={};
    for(const fn of convoDbDriverFunctions){
        driver[fn]=()=>Promise.resolve({
            success:false,
            error:'Driver access is not allowed through a permission boundary',
            statusCode:401,
        });
    }
    return driver as any as ConvoDbDriver;
}

/**
 * The ConvoDbPermissionBoundary class wraps an existing ConvoDb and ensures all calls to the wrapped
 * database use the provided `identityPath`. Permissions boundaries allow save access from external
 * callers ensuring that their access to the wrapped database is restricted to their identityPath.
 * The provided `identityPath` will be used to set the `permissionFrom` of all calls to the wrapped
 * database. The permissionFrom value supplied by external callers will always be overwritten.
 * The identity chain options (`identityCollection` and `disableDbIdentityChaining`) supplied by
 * external callers are also always overwritten by the options the boundary was created with.
 * External callers are not allowed to issue driver commands and will receive a 401 response
 * if they try.
 */
export class ConvoDbPermissionBoundary implements ConvoDb
{
    public readonly dbName:string;
    public readonly auth:ConvoDbAuthManager;
    public readonly identityPath:string;
    public readonly chainOptions:ConvoIdentityChainOptions;
    readonly _driver:ConvoDbDriver;
    public lastUsed=Date.now();

    readonly #db:ConvoDb;

    public constructor({
        proxiedDb,
        identityPath,
        identityCollection,
        disableDbIdentityChaining,
    }:ConvoDbPermissionBoundaryOptions){
        this.dbName=proxiedDb.dbName;
        this._driver=createDeniedDriver();
        this.#db=proxiedDb;
        this.identityPath=identityPath;
        this.chainOptions=getConvoIdentityChainOptions({identityCollection,disableDbIdentityChaining});
        this.auth=new ConvoDbAuthManager(this,{disableBoundaries:true});
    }

    public initAsync():PromiseResultTypeVoid{
        return Promise.resolve({
            success:true,
        })
    }

    public get isDisposed(){return this.#db.isDisposed}

    public dispose():void{
        // do nothing
    }

    public readBlobStringAsync(path: string, _permissionFrom?: string): PromiseResultType<string | undefined> {
        return this.#db.readBlobStringAsync(path,this.identityPath,this.chainOptions);
    }

    
    public openBlobAsync(path:string):PromiseResultType<ReadableStream>{
        return this.#db.openBlobAsync(path,this.identityPath,this.chainOptions);
    }

    public writeBlobAsync(path:string,blob:string|Blob|ReadableStream|null):PromiseResultTypeVoid{
        return this.#db.writeBlobAsync(path,blob,this.identityPath,this.chainOptions);
    }
    
    public hasBlobAsync(path:string):PromiseResultType<boolean>{
        return this.#db.hasBlobAsync(path,this.identityPath,this.chainOptions);
    }

    public callFunctionAsync<T extends Record<string, any> = Record<string, any>>(path: string, args: Record<string, any>, _permissionFrom?: string): PromiseResultType<T | undefined> {
        return this.#db.callFunctionAsync(path,args,this.identityPath,this.chainOptions);
    }

    public callFunctionWithSchemaAsync<TInput, TOutput>(inputSchema: ZodType<TInput>, outputSchema: ZodType<TOutput>, path: string, args: TInput, _permissionFrom?: string): PromiseResultType<TOutput> {
        return this.#db.callFunctionWithSchemaAsync(inputSchema,outputSchema,path,args,this.identityPath,this.chainOptions);
    }

    public callFunctionReturnValueAsync<T extends Record<string, any> = Record<string, any>>(path: string, args: Record<string, any>, _permissionFrom?: string): PromiseResultType<T> {
        return this.#db.callFunctionReturnValueAsync(path,args,this.identityPath,this.chainOptions);
    }

    public callFunctionReturnNodeAsync(path: string, args: Record<string, any>, _permissionFrom?: string): PromiseResultType<ConvoNode | undefined> {
        return this.#db.callFunctionReturnNodeAsync(path,args,this.identityPath,this.chainOptions);
    }

    public queryNodesAsync<TKeys extends ConvoNodeKeySelection = undefined>(query: ConvoNodeQuery<TKeys>): PromiseResultType<ConvoNodeQueryResult<ConvoNodeQueryKeysToSelection<TKeys>>> {
        return this.#db.queryNodesAsync(applyIdentityToConvoDbQuery(this.identityPath,query,this.chainOptions) as ConvoNodeQuery<TKeys>);
    }

    public streamNodesAsync<TKeys extends ConvoNodeKeySelection = undefined>(query: ConvoNodeQuery<TKeys>, cancel?: CancelToken): AsyncIterableIterator<ConvoNodeStreamItem<ConvoNodeQueryKeysToSelection<TKeys>>> {
        return this.#db.streamNodesAsync(applyIdentityToConvoDbQuery(this.identityPath,query,this.chainOptions) as ConvoNodeQuery<TKeys>,cancel);
    }

    public getNodesByPathAsync(path: string, _permissionFrom?: string): PromiseResultType<ConvoNodeQueryResult<keyof ConvoNode>> {
        return this.#db.getNodesByPathAsync(path,this.identityPath,this.chainOptions);
    }

    public getNodeByPathAsync(path: string, _permissionFrom?: string): PromiseResultType<ConvoNode | undefined> {
        return this.#db.getNodeByPathAsync(path,this.identityPath,this.chainOptions);
    }

    public requireNodeByPathAsync(path:string,_permissionFrom?:string):PromiseResultType<ConvoNode>{
        return this.#db.requireNodeByPathAsync(path,this.identityPath,this.chainOptions);
    }

    public getNodePermissionAsync(_fromPath: string, toPath: string): PromiseResultType<ConvoNodePermissionType> {
        return this.#db.getNodePermissionAsync(this.identityPath,toPath,this.chainOptions);
    }

    public checkNodePermissionAsync(_fromPath: string, toPath: string, type: ConvoNodePermissionType, matchAny?: boolean): PromiseResultTypeVoid {
        return this.#db.checkNodePermissionAsync(this.identityPath,toPath,type,matchAny,this.chainOptions);
    }

    public insertNodeAsync(node: ConvoNode, options?: InsertConvoNodeOptions): PromiseResultType<ConvoNode> {
        return this.#db.insertNodeAsync(node,applyIdentityToPermission(this.identityPath,options??{},this.chainOptions))
    }

    public updateNodeAsync(node: ConvoNodeUpdate, options?: UpdateConvoNodeOptions): PromiseResultTypeVoid {
        return this.#db.updateNodeAsync(node,applyIdentityToPermission(this.identityPath,options??{},this.chainOptions));
    }

    public deleteNodeAsync(path: string, options?: DeleteConvoNodeOptions): PromiseResultTypeVoid {
        return this.#db.deleteNodeAsync(path,applyIdentityToPermission(this.identityPath,options??{},this.chainOptions));
    }

    public queryEdgesAsync(query: ConvoNodeEdgeQuery): PromiseResultType<ConvoNodeEdgeQueryResult> {
        return this.#db.queryEdgesAsync(applyIdentityToPermission(this.identityPath,query));
    }

    public getEdgeByIdAsync(id: string, _permissionFrom?: string): PromiseResultType<ConvoNodeEdge> {
        return this.#db.getEdgeByIdAsync(id,this.identityPath);
    }

    public insertEdgeAsync(edge: Omit<ConvoNodeEdge, "id">, options?: InsertConvoNodeEdgeOptions): PromiseResultType<ConvoNodeEdge> {
        return this.#db.insertEdgeAsync(edge,applyIdentityToPermission(this.identityPath,options??{},this.chainOptions));
    }

    public updateEdgeAsync(update: ConvoNodeEdgeUpdate, options?: UpdateConvoNodeEdgeOptions): PromiseResultTypeVoid {
        return this.#db.updateEdgeAsync(update,applyIdentityToPermission(this.identityPath,options??{},this.chainOptions));
    }

    public deleteEdgeAsync(id: string, options?: DeleteConvoNodeEdgeOptions): PromiseResultTypeVoid {
        return this.#db.deleteEdgeAsync(id,applyIdentityToPermission(this.identityPath,options??{},this.chainOptions));
    }

    public queryEmbeddingsAsync(query: ConvoNodeEmbeddingQuery): PromiseResultType<ConvoNodeEmbeddingQueryResult> {
        return this.#db.queryEmbeddingsAsync(applyIdentityToPermission(this.identityPath,query));
    }

    public getEmbeddingByIdAsync(id: string, _permissionFrom?: string): PromiseResultType<ConvoNodeEmbedding> {
        return this.#db.getEmbeddingByIdAsync(id,this.identityPath);
    }

    public insertEmbeddingAsync(embedding: Omit<ConvoNodeEmbedding, "id">, options?: InsertConvoNodeEmbeddingOptions): PromiseResultType<ConvoNodeEmbedding> {
        return this.#db.insertEmbeddingAsync(embedding,applyIdentityToPermission(this.identityPath,options??{},this.chainOptions));
    }

    public updateEmbeddingAsync(update: ConvoNodeEmbeddingUpdate, options?: UpdateConvoNodeEmbeddingOptions): PromiseResultTypeVoid {
        return this.#db.updateEmbeddingAsync(update,applyIdentityToPermission(this.identityPath,options??{},this.chainOptions));
    }

    public deleteEmbeddingAsync(id: string, options?: DeleteConvoNodeEmbeddingOptions): PromiseResultTypeVoid {
        return this.#db.deleteEmbeddingAsync(id,applyIdentityToPermission(this.identityPath,options??{},this.chainOptions));
    }

    public executeCommandAsync<TKeys extends ConvoNodeKeySelection = "*">(command: ConvoDbCommand<TKeys>): PromiseResultType<ConvoDbCommandResult<TKeys>> {
        const r=applyIdentityToConvoDbCommand(this.identityPath,command,this.chainOptions);
        if(!r.success){
            return Promise.resolve(r);
        }
        return this.#db.executeCommandAsync(command);
    }

    public executeCommandsAsync(commands: ConvoDbCommand<any>[]): PromiseResultType<ConvoDbCommandResult<any>[]> {
        const r=applyIdentityToConvoDbCommands(this.identityPath,commands,this.chainOptions);
        if(!r.success){
            return Promise.resolve(r);
        }
        return this.#db.executeCommandsAsync(commands);
    }

}
