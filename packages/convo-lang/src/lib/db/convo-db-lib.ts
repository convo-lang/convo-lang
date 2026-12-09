import { ResultTypeError, ResultTypeVoid } from "../result-type.js";
import { ConvoDbCommand, ConvoDbDriver, ConvoDbDriverFunction, convoDbDriverFunctions, ConvoIdentityChainOptions, ConvoNodeCondition, ConvoNodePermissionType, ConvoNodeQuery, ConvoNodeQueryStep, isConvoNodeGroupCondition, isConvoNodePropertyCondition } from "./convo-db-types.js";

/**
 * Normalizes a convo node path.
 * 
 * Normalization rules:
 * - leading and trailing whitespace is trimmed
 * - the path must be absolute and start with `/`
 * - duplicate slashes are collapsed to a single slash
 * - trailing slashes are removed except for the root path `/`
 * - `.` and `..` path segments are not allowed
 * - empty strings are invalid
 * 
 * Wildcard rules:
 * - `none` no `*` characters are allowed
 * - `end` validates query path globs and is retained for backwards compatibility
 * - `any` validates query path globs
 * - `*` matches zero or more characters within a single path segment
 * - `**` matches zero or more complete path segments and must be its own path segment
 * - `*` and `**` are the only supported wildcard tokens
 * 
 * Returns the normalized path or `undefined` if the path is invalid.
 */
export const normalizeConvoNodePath=(path:string|null|undefined,wildcard:'none'|'end'|'any'):string|undefined=>{
    path=path?.trim();

    if(!path || path.includes(reservedPathSuffix)){
        return undefined;
    }

    if(path[0]!=="/"){
        return undefined;
    }

    path=path.replace(/\/+/g,'/');

    if(path!=="/" && path.endsWith('/')){
        path=path.replace(/\/+$/,'');
    }

    const parts=path.split('/');

    for(let i=1;i<parts.length;i++){
        const part=parts[i];
        if(part==="." || part===".."){
            return undefined;
        }
    }

    switch(wildcard){
        case 'none':
            if(path.includes('*')){
                return undefined;
            }
            break;

        case 'end':
        case 'any':
            if(!isValidConvoNodePathGlob(parts)){
                return undefined;
            }
            break;
    }

    return path;
}

export const validateConvoNodeCondition=(condition:ConvoNodeCondition):string|undefined=>{
    if(isConvoNodePropertyCondition(condition)){
        if(
            (condition.target==='path' || condition.target==='toPath' || condition.target==='fromPath') &&
            (condition.op==='=' || condition.op==='!=') &&
            (typeof condition.value==='string') &&
            normalizeConvoNodePath(condition.value,'none')!==condition.value
        ){
            return `condition path value should be normalized`;
        }
        if( (
                condition.op==='in' || condition.op==='all-in' || condition.op==='any-in' ||
                condition.op==='contains-all' || condition.op==='contains-any'
            ) && !Array.isArray(condition.value)
        ){
            return `condition value must be array for op(${condition.op})`
        }
    }else if(isConvoNodeGroupCondition(condition)){
        for(const c of condition.conditions){
            const error=validateConvoNodeCondition(c);
            if(error){
                return error;
            }
        }
    }else{
        return 'Unknown condition type';
    }
    return undefined;
}

const reservedPathSuffix='.@db-';

const isValidConvoNodePathGlob=(parts:string[]):boolean=>{
    for(let i=1;i<parts.length;i++){
        const part=parts[i];
        if(!part){
            continue;
        }
        if(!part.includes('*')){
            continue;
        }
        if(part==='**'){
            continue;
        }
        if(part.includes('**')){
            return false;
        }
    }
    return true;
}

export const validateConvoNodeQuery=(query:ConvoNodeQuery<any>):string|undefined=>{
    if( query.permissionFrom!==undefined && (
            normalizeConvoNodePath(query.permissionFrom,'none')!==query.permissionFrom ||
            query.permissionFrom.includes(reservedPathSuffix)
        )
    ){
        return `Invalid query permissionFrom. permissionFrom:${query.permissionFrom}`
    }
    for(let i=0;i<query.steps.length;i++){
        const step=query.steps[i];
        if(!step){
            return `Undefined step at index ${i}`;
        }
        if( step.path!==undefined && (
                normalizeConvoNodePath(step.path,'any')!==step.path ||
                step.path.includes(reservedPathSuffix)
            )
        ){
            return `Invalid step path. stepIndex: ${i}, path:${step.path}`
        }
        if( step.permissionFrom!==undefined && (
                normalizeConvoNodePath(step.permissionFrom,'none')!==step.permissionFrom ||
                step.permissionFrom.includes(reservedPathSuffix)
            )
        ){
            return `Invalid step permissionFrom. stepIndex: ${i}, permissionFrom:${step.permissionFrom}`
        }

        if(step.condition){
            const error=validateConvoNodeCondition(step.condition);
            if(error){
                return error;
            }
        }

        if(step.edge && (typeof step.edge==='object')){
            const error=validateConvoNodeCondition(step.edge);
            if(error){
                return error;
            }
        }
        
    }

    if(query.watch){
        const last=query.steps[query.steps.length-1];
        if(last){
            for(const e in last){
                switch(e as keyof ConvoNodeQueryStep){
                    case 'path':
                    case 'condition':
                    case 'permissionFrom':
                    case 'permissionRequired':
                        break;

                    default:
                        return 'The last step of a watch query can only use the path, condition and permission properties';
                }
            }
        }
    }

    return undefined;
}

/**
 * Returns true if `grant` satisfies the required permission `type`. If `matchAny` is true any
 * bit of `type` present in `grant` satisfies the requirement, otherwise all bits are required.
 */
export const isConvoNodePermissionGranted=(grant:ConvoNodePermissionType,type:ConvoNodePermissionType,matchAny?:boolean):boolean=>{
    return matchAny?(grant&type)!==0:(grant&type)===type;
}

/**
 * Returns a new object containing only the defined identity chain options of `source`
 */
export const getConvoIdentityChainOptions=(source:ConvoIdentityChainOptions|null|undefined):ConvoIdentityChainOptions=>{
    const options:ConvoIdentityChainOptions={};
    if(source?.identityCollection){
        options.identityCollection=source.identityCollection;
    }
    if(source?.disableDbIdentityChaining){
        options.disableDbIdentityChaining=true;
    }
    return options;
}

/**
 * Overwrites the identity chain options of `target` with the values of `chain`. Values not defined
 * by `chain` are removed from `target` so callers can not supply their own identity collections.
 */
export const applyIdentityChainOptions=<T extends ConvoIdentityChainOptions>(target:T,chain:ConvoIdentityChainOptions|undefined):T=>{
    if(chain?.identityCollection){
        target.identityCollection=chain.identityCollection;
    }else{
        delete target.identityCollection;
    }
    if(chain?.disableDbIdentityChaining){
        target.disableDbIdentityChaining=true;
    }else{
        delete target.disableDbIdentityChaining;
    }
    return target;
}


/**
 * Calls a ConvoDbDriver function and ensures the specified function is an allowed function to be called
 */
export const callConvoDbDriverCmdAsync=<FN extends ConvoDbDriverFunction>(
    driver:ConvoDbDriver,
    fn:FN,
    args:Parameters<ConvoDbDriver[FN]>
):ReturnType<ConvoDbDriver[FN]>=>{
    if(!convoDbDriverFunctions.includes(fn)){
        const error:ResultTypeError={
            success:false,
            error:'Invalid ConvoDb driver function',
            statusCode:400,
        };
        return Promise.resolve(error) as any;
    }
    return (driver[fn] as any)(...args);
}

/**
 * Sets the `permissionFrom` and `permissionRequired` of the query and each step based on
 * `identityPath` and the action being taken by the step. Read permission is always required for
 * the final set of nodes returned by the query. The identity chain options of the query are
 * overwritten by `chain`.
 */
export const applyIdentityToConvoDbQuery=(identityPath:string,query:ConvoNodeQuery<any>,chain?:ConvoIdentityChainOptions):ConvoNodeQuery<any>=>{
    query.permissionFrom=identityPath;
    query.permissionRequired=(query.permissionRequired??ConvoNodePermissionType.none)|ConvoNodePermissionType.read;
    applyIdentityChainOptions(query,chain);

    for(const step of query.steps){
        step.permissionFrom=identityPath;
        step.permissionRequired=(
            (step.permissionRequired??ConvoNodePermissionType.none)|
            (step.call?ConvoNodePermissionType.execute:ConvoNodePermissionType.read)
        );
    }
    return query;
}

/**
 * Sets the permissionFrom of the given object to `identityPath` and overwrites its identity chain
 * options with `chain`.
 */
export const applyIdentityToPermission=<T extends {permissionFrom?:string}&ConvoIdentityChainOptions>(
    identityPath:string,
    permissionObject:T,
    chain?:ConvoIdentityChainOptions
):T=>{
    permissionObject.permissionFrom=identityPath;
    applyIdentityChainOptions(permissionObject,chain);
    return permissionObject;
}

/**
 * Applies the identityPath to all properties of all commands. Changes to the commands are made in-place,
 * mutating the commands.
 */
export const applyIdentityToConvoDbCommands=(identityPath:string,cmds:ConvoDbCommand[],chain?:ConvoIdentityChainOptions):ResultTypeVoid=>{
    for(const cmd of cmds){
        const r=applyIdentityToConvoDbCommand(identityPath,cmd,chain);
        if(!r.success){
            return r;
        }
    }
    return {success:true}
}

/**
 * Applies the identityPath to all properties of the command. Changes to the command are made in-place,
 * mutating the command.
 */
export const applyIdentityToConvoDbCommand=(identityPath:string,cmd:ConvoDbCommand<any>,chain?:ConvoIdentityChainOptions):ResultTypeVoid=>{
    for(const e in cmd){
        switch(e as keyof ConvoDbCommand){

            case 'queryNodes':
                if(cmd.queryNodes){
                    applyIdentityToConvoDbQuery(identityPath,cmd.queryNodes.query,chain);
                }
                break;

            case 'getNodesByPath':
                if(cmd.getNodesByPath){
                    applyIdentityToPermission(identityPath,cmd.getNodesByPath,chain);
                }
                break;

            case 'getNodePermission':
                if(cmd.getNodePermission){
                    cmd.getNodePermission.fromPath=identityPath;
                    applyIdentityChainOptions(cmd.getNodePermission,chain);
                }
                break;

            case 'checkNodePermission':
                if(cmd.checkNodePermission){
                    cmd.checkNodePermission.fromPath=identityPath;
                    applyIdentityChainOptions(cmd.checkNodePermission,chain);
                }
                break;

            case 'insertNode':
                if(cmd.insertNode){
                    cmd.insertNode.options=applyIdentityToPermission(identityPath,cmd.insertNode.options??{},chain);
                }
                break;

            case 'updateNode':
                if(cmd.updateNode){
                    cmd.updateNode.options=applyIdentityToPermission(identityPath,cmd.updateNode.options??{},chain);
                }
                break;

            case 'deleteNode':
                if(cmd.deleteNode){
                    cmd.deleteNode.options=applyIdentityToPermission(identityPath,cmd.deleteNode.options??{},chain);
                }
                break;

            case 'queryEdges':
                if(cmd.queryEdges){
                    applyIdentityToPermission(identityPath,cmd.queryEdges.query);
                }
                break;

            case 'getEdgeById':
                if(cmd.getEdgeById){
                    applyIdentityToPermission(identityPath,cmd.getEdgeById);
                }
                break;

            case 'insertEdge':
                if(cmd.insertEdge){
                    cmd.insertEdge.options=applyIdentityToPermission(identityPath,cmd.insertEdge.options??{},chain);
                }
                break;

            case 'updateEdge':
                if(cmd.updateEdge){
                    cmd.updateEdge.options=applyIdentityToPermission(identityPath,cmd.updateEdge.options??{},chain);
                }
                break;

            case 'deleteEdge':
                if(cmd.deleteEdge){
                    cmd.deleteEdge.options=applyIdentityToPermission(identityPath,cmd.deleteEdge.options??{},chain);
                }
                break;

            case 'queryEmbeddings':
                if(cmd.queryEmbeddings){
                    applyIdentityToPermission(identityPath,cmd.queryEmbeddings.query);
                }
                break;

            case 'getEmbeddingById':
                if(cmd.getEmbeddingById){
                    applyIdentityToPermission(identityPath,cmd.getEmbeddingById);
                }
                break;

            case 'insertEmbedding':
                if(cmd.insertEmbedding){
                    cmd.insertEmbedding.options=applyIdentityToPermission(identityPath,cmd.insertEmbedding.options??{},chain);
                }
                break;

            case 'updateEmbedding':
                if(cmd.updateEmbedding){
                    cmd.updateEmbedding.options=applyIdentityToPermission(identityPath,cmd.updateEmbedding.options??{},chain);
                }
                break;

            case 'deleteEmbedding':
                if(cmd.deleteEmbedding){
                    cmd.deleteEmbedding.options=applyIdentityToPermission(identityPath,cmd.deleteEmbedding.options??{},chain);
                }
                break;

            case 'hasBlob':
                if(cmd.hasBlob){
                    applyIdentityToPermission(identityPath,cmd.hasBlob,chain);
                }
                break;

            case 'openBlob':
                if(cmd.openBlob){
                    applyIdentityToPermission(identityPath,cmd.openBlob,chain);
                }
                break;

            case 'writeBlob':
                if(cmd.writeBlob){
                    applyIdentityToPermission(identityPath,cmd.writeBlob,chain);
                }
                break;

            case 'driverCmd':
                return {
                    success:false,
                    error:'Driver commands are not allowed to passed between permission boundaries',
                    statusCode:401,
                }

            default:
                return {
                    success:false,
                    error:`Unknown ConvoDbCommand property: ${e}`,
                    statusCode:400
                }
        }
    }
    return {success:true}
}
