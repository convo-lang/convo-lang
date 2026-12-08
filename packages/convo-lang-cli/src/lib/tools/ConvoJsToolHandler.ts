import type { ConvoToolCall, ConvoToolLanguageHandler } from "@convo-lang/convo-lang";
import { callConvoToolWrapperAsync, requireConvoToolCommandAsync } from "../convo-tool-runner.js";

/**
 * Calls an exported function of a JavaScript or TypeScript module by running a generated ES module
 * wrapper. The first available command is used to run the wrapper.
 * @param call The function to call
 * @param language Name of the language used in error messages
 * @param commands Commands that can run the wrapper in order of preference
 */
export const callConvoJsModuleToolAsync=async (call:ConvoToolCall,language:string,commands:string[]):Promise<any>=>{
    const command=await requireConvoToolCommandAsync(language,commands);
    return await callConvoToolWrapperAsync({
        call,
        wrapperExt:'.mjs',
        getCommand:wrapperPath=>({command,args:[wrapperPath]}),
        createWrapper:({tag,sourcePath,argsLiteral})=>[
            'import { pathToFileURL } from "node:url";',
            '',
            `const tag = ${JSON.stringify(tag)};`,
            `const sourcePath = ${JSON.stringify(sourcePath)};`,
            `const fnName = ${JSON.stringify(call.functionName)};`,
            `const args = ${argsLiteral};`,
            '',
            'const emit = value => process.stdout.write("\\n" + tag + JSON.stringify(value) + "\\n", () => process.exit(0));',
            '',
            'try {',
            '    const mod = await import(pathToFileURL(sourcePath).href);',
            '    const fn = mod[fnName] ?? mod.default?.[fnName];',
            '    if (typeof fn !== "function") {',
            '        throw new Error("Function " + fnName + " is not exported by " + sourcePath);',
            '    }',
            '    const result = await fn(...JSON.parse(args));',
            '    emit({ result: result === undefined ? null : result });',
            '} catch (ex) {',
            '    emit({ error: ex?.message ?? String(ex) });',
            '}',
            '',
        ].join('\n'),
    });
}

/**
 * Imports JavaScript functions using the `!tools` modifier. Functions are called by running a
 * generated ES module wrapper using bun or node. Functions must be exported.
 */
export class ConvoJsToolHandler implements ConvoToolLanguageHandler
{
    public readonly language='javascript';

    public readonly extensions=['.js','.mjs','.cjs'];

    public readonly lineComments=['//'];

    public readonly blockComment={open:'/*',close:'*/'};

    public readonly functionPattern=/^(?:export[ \t]+)?(?:default[ \t]+)?(?:(?:async[ \t]+)?function\b[ \t]*\*?[ \t]*|(?:const|let|var)[ \t]+)(?<name>[A-Za-z_$][\w$]*)(?=[ \t]*\(|[ \t]*=[ \t]*(?:async[ \t]*)?(?:function\b|\([^)\n]*\)[ \t]*=>|[A-Za-z_$][\w$]*[ \t]*=>))/;

    public callFunctionAsync(call:ConvoToolCall):Promise<any>
    {
        return callConvoJsModuleToolAsync(call,'JavaScript',['bun','node']);
    }
}
