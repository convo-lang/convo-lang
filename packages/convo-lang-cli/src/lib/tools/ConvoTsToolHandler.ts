import { ConvoToolCall, ConvoToolFunction, ConvoToolLanguageHandler, ConvoToolSource, convoDescriptionToComment } from "@convo-lang/convo-lang";
import { CancelToken, getErrorMessage } from "@iyio/common";
import { pathExistsAsync } from "@iyio/node-common";
import { dirname, join, resolve } from "node:path";
import { convertConvoInterfacesAsync } from "../convo-interface-converter.js";
import { callConvoJsModuleToolAsync } from "./ConvoJsToolHandler.js";

/**
 * Max number of parent directories searched for a tsconfig file
 */
const maxTsConfigSearchDepth=400;

const getTsConfigAsync=async (dir:string):Promise<string|undefined>=>{
    for(let i=0;i<maxTsConfigSearchDepth && dir && dir!=='.' && dir!=='/' && dir!=='./';i++){
        const tsConfig=join(dir,'tsconfig.json');
        if(await pathExistsAsync(tsConfig)){
            return tsConfig;
        }
        dir=dirname(dir);
    }
    return undefined;
}

interface TsFunctionInfo
{
    name:string;
    description?:string;
    local:boolean;
    args:{
        name:string;
        type:string;
        description?:string;
        optional?:boolean;
    }[];
}

const createTsToolConvo=(fn:TsFunctionInfo):string=>{
    const args=fn.args.map(a=>(
        `${a.description?convoDescriptionToComment(a.description,'    ')+'\n':''}    ${a.name}${a.optional?'?':''}:${a.type}`
    ));
    return (
        `${fn.description?convoDescriptionToComment(fn.description)+'\n':''}> ${fn.local?'local':'extern'} ${fn.name}(${
            args.length?`\n${args.join('\n')}\n`:''
        })`
    );
}

/**
 * Imports TypeScript functions using the `!tools` modifier. Exported functions are discovered
 * using ts-morph and their signatures and JSDoc descriptions are converted to convo. A
 * `/** @convo ... *\/` block overrides the discovered definition of a function. ts-morph is not
 * used when importing using `!extern`.
 *
 * Functions are called by running a generated wrapper using bun or tsx.
 */
export class ConvoTsToolHandler implements ConvoToolLanguageHandler
{
    public readonly language='typescript';

    public readonly extensions=['.ts','.mts','.cts'];

    public readonly lineComments=['//'];

    public readonly blockComment={open:'/*',close:'*/'};

    public readonly functionPattern=/^(?:export[ \t]+)?(?:default[ \t]+)?(?:(?:async[ \t]+)?function\b[ \t]*\*?[ \t]*|(?:const|let|var)[ \t]+)(?<name>[A-Za-z_$][\w$]*)(?=[ \t]*[(<]|[ \t]*(?::[^=\n]+)?=[ \t]*(?:async[ \t]*)?(?:function\b|\([^\n]*=>|<[^\n]*=>|[A-Za-z_$][\w$]*[ \t]*=>))/;

    public async getFunctionsAsync({filePath,extern}:ConvoToolSource):Promise<ConvoToolFunction[]>
    {
        if(extern){
            return [];
        }

        const path=resolve(filePath);
        const tsConfig=await getTsConfigAsync(dirname(path));
        if(!tsConfig){
            throw new Error(`No tsconfig.json found for ${filePath}`);
        }

        let projects:Awaited<ReturnType<typeof convertConvoInterfacesAsync>>;
        try{
            projects=await convertConvoInterfacesAsync({
                syncTsConfig:[tsConfig],
                // not written to since noOut is true, the directory of the file is used since it exists
                syncOut:dirname(path),
                noOut:true,
                allExports:true,
                targetSourceFiles:[path],
            },new CancelToken());
        }catch(ex){
            throw new Error(`Unable to read functions of ${filePath} using ${tsConfig} - ${getErrorMessage(ex)}`);
        }

        const functions:ConvoToolFunction[]=[];
        for(const project of projects){
            for(const mod of project.mods){
                for(const fn of Object.values(mod.externFunctions??{})){
                    functions.push({
                        name:fn.name,
                        params:fn.args.map(a=>a.name),
                        local:fn.local||undefined,
                        convo:createTsToolConvo(fn),
                    });
                }
            }
        }
        return functions;
    }

    public callFunctionAsync(call:ConvoToolCall):Promise<any>
    {
        return callConvoJsModuleToolAsync(call,'TypeScript',['bun','tsx']);
    }
}
