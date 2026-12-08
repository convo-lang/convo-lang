import type { ConvoToolCall } from "@convo-lang/convo-lang";
import { CancelToken, getErrorMessage, uuid } from "@iyio/common";
import { spawn } from "node:child_process";
import { rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";

/**
 * Max number of characters of stderr included in error messages
 */
const maxErrorOutputLength=2000;

export interface ConvoToolProcessOptions
{
    command:string;
    args?:string[];
    cwd?:string;
    /**
     * When canceled the process is killed and the returned promise rejects
     */
    cancelToken?:CancelToken;
}

export interface ConvoToolProcessResult
{
    stdout:string;
    stderr:string;
    exitCode:number|null;
}

/**
 * Runs a process without a shell and returns its output. Arguments are passed as an array so
 * they do not need to be quoted.
 */
export const runConvoToolProcessAsync=({
    command,
    args=[],
    cwd,
    cancelToken,
}:ConvoToolProcessOptions):Promise<ConvoToolProcessResult>=>new Promise((resolvePromise,reject)=>{
    if(cancelToken?.isCanceled){
        reject(new Error('Tool call canceled'));
        return;
    }

    const child=spawn(command,args,{cwd,stdio:['ignore','pipe','pipe'],windowsHide:true});
    const stdout:string[]=[];
    const stderr:string[]=[];
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data',d=>stdout.push(d));
    child.stderr.on('data',d=>stderr.push(d));

    let canceled=false;
    const unsubscribe=cancelToken?.subscribe(()=>{
        canceled=true;
        child.kill();
    });

    child.on('error',ex=>{
        unsubscribe?.();
        reject(new Error(`Unable to run ${command} - ${getErrorMessage(ex)}`));
    });

    child.on('close',exitCode=>{
        unsubscribe?.();
        if(canceled){
            reject(new Error('Tool call canceled'));
        }else{
            resolvePromise({stdout:stdout.join(''),stderr:stderr.join(''),exitCode});
        }
    });
});

const commandCache:Record<string,Promise<string|undefined>>={};

/**
 * Returns the first command that can be run successfully with the version argument. Results are
 * cached.
 * @param commands Commands to try in order
 * @param versionArg Argument used to test the command. Most commands use `--version` but some,
 *                   such as go, use `version`.
 */
export const findConvoToolCommandAsync=(commands:string[],versionArg='--version'):Promise<string|undefined>=>{
    const key=`${versionArg}::${commands.join(',')}`;
    return commandCache[key]??(commandCache[key]=(async ()=>{
        for(const command of commands){
            try{
                const r=await runConvoToolProcessAsync({command,args:[versionArg]});
                if(r.exitCode===0){
                    return command;
                }
            }catch{
                // try next command
            }
        }
        return undefined;
    })());
}

/**
 * Same as findConvoToolCommandAsync but throws if none of the commands are available
 */
export const requireConvoToolCommandAsync=async (language:string,commands:string[],versionArg='--version'):Promise<string>=>{
    const command=await findConvoToolCommandAsync(commands,versionArg);
    if(!command){
        throw new Error(`${language} tools require one of the following commands to be installed: ${commands.join(', ')}`);
    }
    return command;
}

export interface ConvoToolCommand
{
    command:string;
    args?:string[];
}

export interface ConvoToolWrapperCtx
{
    /**
     * Unique tag the wrapper must print directly before its JSON output
     */
    tag:string;

    /**
     * Path the wrapper will be written to
     */
    wrapperPath:string;

    /**
     * Absolute path of the file containing the called function
     */
    sourcePath:string;

    /**
     * Directory of the file containing the called function
     */
    sourceDir:string;

    /**
     * JSON array of the positional arguments
     */
    argsJson:string;

    /**
     * `argsJson` as a double quoted string literal valid in JavaScript, Python and Go.
     */
    argsLiteral:string;
}

export interface ConvoToolWrapperRequest
{
    call:ConvoToolCall;

    /**
     * File extension of the wrapper including the dot
     */
    wrapperExt:string;

    /**
     * If true the wrapper is written next to the source file. This is needed by languages that
     * import or compile siblings of the source file. By default the wrapper is written to the OS
     * temp directory.
     */
    besideSource?:boolean;

    /**
     * Creates the source of the wrapper. The wrapper must parse the arguments, call the function
     * with the arguments positionally, then write the tag directly followed by a single line of
     * JSON to stdout. The JSON must be either `{"result":value}` or `{"error":message}`
     */
    createWrapper:(ctx:ConvoToolWrapperCtx)=>string;

    /**
     * Returns the command used to run the wrapper
     */
    getCommand:(wrapperPath:string)=>ConvoToolCommand|Promise<ConvoToolCommand>;
}

/**
 * Creates a unique tag used to find the output of a wrapper in stdout
 */
export const createConvoToolOutputTag=():string=>`__CONVO_TOOL_RESULT_${uuid()}__`;

export interface ConvoToolOutput
{
    result?:any;
    error?:any;
}

/**
 * Parses the output written by a wrapper. The last instance of the tag is used and the JSON
 * following the tag is read from a single line. Undefined is returned if the tag is not found or
 * the JSON is invalid.
 */
export const parseConvoToolOutput=(stdout:string,tag:string):ConvoToolOutput|undefined=>{
    const i=stdout.lastIndexOf(tag);
    if(i===-1){
        return undefined;
    }
    try{
        const value=JSON.parse(stdout.substring(i+tag.length).split(/\r?\n/,1)[0]??'');
        return (value && (typeof value === 'object'))?value:undefined;
    }catch{
        return undefined;
    }
}

/**
 * Calls a function by writing a wrapper file, running it and reading the result from its output.
 * The wrapper file is always deleted.
 */
export const callConvoToolWrapperAsync=async ({
    call,
    wrapperExt,
    besideSource,
    createWrapper,
    getCommand,
}:ConvoToolWrapperRequest):Promise<any>=>{

    const sourcePath=resolve(call.filePath);
    const sourceDir=dirname(sourcePath);
    const wrapperPath=join(besideSource?sourceDir:tmpdir(),`convo-tool-call-${uuid()}${wrapperExt}`);
    const tag=createConvoToolOutputTag();

    // dropping trailing undefined values lets the default values of the function be used
    const args=[...call.args];
    while(args.length && args[args.length-1]===undefined){
        args.pop();
    }
    const argsJson=JSON.stringify(args);

    const {command,args:commandArgs=[]}=await getCommand(wrapperPath);

    await writeFile(wrapperPath,createWrapper({
        tag,
        wrapperPath,
        sourcePath,
        sourceDir,
        argsJson,
        argsLiteral:JSON.stringify(argsJson),
    }));

    try{
        const r=await runConvoToolProcessAsync({
            command,
            args:commandArgs,
            cwd:call.cwd??sourceDir,
            cancelToken:call.cancelToken,
        });

        return getConvoToolOutputResult(call.functionName,r,tag);
    }finally{
        await rm(wrapperPath,{force:true}).catch(()=>{/* */});
    }
}


/**
 * Returns the result written by a wrapper. An error is thrown if the wrapper wrote an error or
 * did not write a result.
 */
export const getConvoToolOutputResult=(functionName:string,r:ConvoToolProcessResult,tag:string):any=>{
    const output=parseConvoToolOutput(r.stdout,tag);
    if(!output){
        const stderr=r.stderr.trim().slice(-maxErrorOutputLength);
        throw new Error(
            `Tool function ${functionName} did not return a result. Exit code: ${r.exitCode}${
                stderr?`\n${stderr}`:''
            }`
        );
    }
    if(output.error!==undefined && output.error!==null){
        throw new Error(typeof output.error === 'string'?output.error:JSON.stringify(output.error));
    }
    return output.result;
}
