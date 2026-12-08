import type { ConvoToolCall, ConvoToolLanguageHandler } from "@convo-lang/convo-lang";
import { dirname, resolve } from "node:path";
import { requireConvoToolCommandAsync, runConvoToolProcessAsync } from "../convo-tool-runner.js";

/**
 * Max number of characters of stderr included in error messages
 */
const maxErrorOutputLength=2000;

/**
 * Sources the file then calls the function with the remaining arguments. $1 is the path of the
 * file and $2 is the name of the function.
 */
const bashScript=[
    'source "$1" || exit $?',
    'fn="$2"',
    'shift 2',
    'declare -F -- "$fn" >/dev/null || { echo "Function $fn is not defined" >&2; exit 127; }',
    '"$fn" "$@"',
].join('\n');

const toBashArg=(value:any):string=>{
    if(typeof value === 'string'){
        return value;
    }
    if(value===undefined || value===null){
        return '';
    }
    if(typeof value === 'object'){
        return JSON.stringify(value);
    }
    return String(value);
}

/**
 * Returns the parsed JSON if the output is valid JSON, otherwise the trimmed output
 */
const parseBashOutput=(stdout:string):any=>{
    const value=stdout.trim();
    if(!value){
        return '';
    }
    try{
        return JSON.parse(value);
    }catch{
        return value;
    }
}

/**
 * Imports bash functions using the `!tools` modifier. Functions are called by sourcing the file
 * and calling the function with the arguments passed positionally. The result is the stdout of
 * the function parsed as JSON when valid.
 */
export class ConvoBashToolHandler implements ConvoToolLanguageHandler
{
    public readonly language='bash';

    public readonly extensions=['.sh','.bash'];

    public readonly lineComments=['#'];

    public readonly functionPattern=/^(?:function[ \t]+)?(?<name>[A-Za-z_]\w*)[ \t]*(?:\([ \t]*\)[ \t]*\{?|\{)/;

    public async callFunctionAsync(call:ConvoToolCall):Promise<any>
    {
        const bash=await requireConvoToolCommandAsync('Bash',['bash']);
        const filePath=resolve(call.filePath);

        // dropping trailing undefined values lets the default values of the function be used
        const args=[...call.args];
        while(args.length && args[args.length-1]===undefined){
            args.pop();
        }

        const r=await runConvoToolProcessAsync({
            command:bash,
            args:['-c',bashScript,'convo-tool',filePath,call.functionName,...args.map(toBashArg)],
            cwd:call.cwd??dirname(filePath),
            cancelToken:call.cancelToken,
        });

        if(r.exitCode!==0){
            const output=(r.stderr.trim()||r.stdout.trim()).slice(-maxErrorOutputLength);
            throw new Error(`Tool function ${call.functionName} failed. Exit code: ${r.exitCode}${output?`\n${output}`:''}`);
        }

        return parseBashOutput(r.stdout);
    }
}
