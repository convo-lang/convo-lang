import type { ConvoToolCall, ConvoToolLanguageHandler } from "@convo-lang/convo-lang";
import { callConvoToolWrapperAsync, requireConvoToolCommandAsync } from "../convo-tool-runner.js";

/**
 * Imports Python functions using the `!tools` modifier. Functions are called by running a
 * generated wrapper that loads the file by path and calls the function.
 */
export class ConvoPythonToolHandler implements ConvoToolLanguageHandler
{
    public readonly language='python';

    public readonly extensions=['.py'];

    public readonly lineComments=['#'];

    public readonly functionPattern=/^(?:async[ \t]+)?def[ \t]+(?<name>[A-Za-z]\w*)[ \t]*\(/;

    public async callFunctionAsync(call:ConvoToolCall):Promise<any>
    {
        const command=await requireConvoToolCommandAsync('Python',['python3','python']);
        return await callConvoToolWrapperAsync({
            call,
            wrapperExt:'.py',
            getCommand:wrapperPath=>({command,args:[wrapperPath]}),
            createWrapper:({tag,sourcePath,sourceDir,argsLiteral})=>[
                'import asyncio, importlib.util, inspect, json, sys',
                '',
                `TAG = ${JSON.stringify(tag)}`,
                `SOURCE_PATH = ${JSON.stringify(sourcePath)}`,
                `SOURCE_DIR = ${JSON.stringify(sourceDir)}`,
                `FN_NAME = ${JSON.stringify(call.functionName)}`,
                `ARGS = ${argsLiteral}`,
                '',
                'def emit(value):',
                '    sys.stdout.write("\\n" + TAG + json.dumps(value, default=str) + "\\n")',
                '    sys.stdout.flush()',
                '',
                'async def resolve(value):',
                '    return await value',
                '',
                'try:',
                '    sys.path.insert(0, SOURCE_DIR)',
                '    spec = importlib.util.spec_from_file_location("convo_tool_source", SOURCE_PATH)',
                '    module = importlib.util.module_from_spec(spec)',
                '    spec.loader.exec_module(module)',
                '    fn = getattr(module, FN_NAME, None)',
                '    if not callable(fn):',
                '        raise Exception("Function " + FN_NAME + " not found in " + SOURCE_PATH)',
                '    result = fn(*json.loads(ARGS))',
                '    if inspect.isawaitable(result):',
                '        result = asyncio.run(resolve(result))',
                '    emit({"result": result})',
                'except BaseException as ex:',
                '    emit({"error": type(ex).__name__ + ": " + str(ex)})',
                '',
            ].join('\n'),
        });
    }
}
