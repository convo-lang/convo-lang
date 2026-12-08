import type { ConvoToolCall, ConvoToolLanguageHandler } from "@convo-lang/convo-lang";
import { resolve } from "node:path";
import { callConvoToolWrapperAsync, requireConvoToolCommandAsync } from "../convo-tool-runner.js";

const goNameReg=/^[A-Za-z_]\w*$/;

/**
 * Imports Go functions using the `!tools` modifier. The file must be `package main` and must not
 * define a `main` function. Functions are called by writing a wrapper next to the file and
 * running `go run file.go wrapper.go`. Arguments are decoded into the parameter types of the
 * function using reflection. Generic functions and methods are not supported.
 */
export class ConvoGoToolHandler implements ConvoToolLanguageHandler
{
    public readonly language='go';

    public readonly extensions=['.go'];

    public readonly lineComments=['//'];

    public readonly blockComment={open:'/*',close:'*/'};

    public readonly functionPattern=/^func[ \t]+(?!(?:main|init)[ \t]*\()(?<name>[A-Za-z_]\w*)[ \t]*\(/;

    public async callFunctionAsync(call:ConvoToolCall):Promise<any>
    {
        if(!goNameReg.test(call.functionName)){
            throw new Error(`Invalid Go function name - ${call.functionName}`);
        }
        const go=await requireConvoToolCommandAsync('Go',['go'],'version');
        const sourcePath=resolve(call.filePath);

        return await callConvoToolWrapperAsync({
            call,
            wrapperExt:'.go',
            besideSource:true,
            getCommand:wrapperPath=>({command:go,args:['run',sourcePath,wrapperPath]}),
            createWrapper:({tag,argsLiteral})=>String.raw`package main

import (
    convoJson "encoding/json"
    convoFmt "fmt"
    convoOs "os"
    convoReflect "reflect"
)

const convoToolTag = ${JSON.stringify(tag)}
const convoToolArgs = ${argsLiteral}

func convoToolEmit(result any, err error) {
    out := map[string]any{}
    if err != nil {
        out["error"] = err.Error()
    } else {
        out["result"] = result
    }
    data, marshalErr := convoJson.Marshal(out)
    if marshalErr != nil {
        data, _ = convoJson.Marshal(map[string]any{"error": marshalErr.Error()})
    }
    convoFmt.Print("\n" + convoToolTag + string(data) + "\n")
    convoOs.Exit(0)
}

func main() {
    defer func() {
        if r := recover(); r != nil {
            convoToolEmit(nil, convoFmt.Errorf("%v", r))
        }
    }()

    var raw []convoJson.RawMessage
    if err := convoJson.Unmarshal([]byte(convoToolArgs), &raw); err != nil {
        convoToolEmit(nil, err)
    }

    fn := convoReflect.ValueOf(${call.functionName})
    fnType := fn.Type()
    in := make([]convoReflect.Value, 0, fnType.NumIn())
    for i := 0; i < fnType.NumIn(); i++ {
        paramType := fnType.In(i)
        if fnType.IsVariadic() && i == fnType.NumIn()-1 {
            elemType := paramType.Elem()
            for j := i; j < len(raw); j++ {
                v := convoReflect.New(elemType)
                if err := convoJson.Unmarshal(raw[j], v.Interface()); err != nil {
                    convoToolEmit(nil, convoFmt.Errorf("invalid argument %d: %v", j+1, err))
                }
                in = append(in, v.Elem())
            }
            break
        }
        v := convoReflect.New(paramType)
        if i < len(raw) {
            if err := convoJson.Unmarshal(raw[i], v.Interface()); err != nil {
                convoToolEmit(nil, convoFmt.Errorf("invalid argument %d: %v", i+1, err))
            }
        }
        in = append(in, v.Elem())
    }

    out := fn.Call(in)

    errorType := convoReflect.TypeOf((*error)(nil)).Elem()
    if n := len(out); n > 0 && fnType.Out(n-1).Implements(errorType) {
        if e, ok := out[n-1].Interface().(error); ok && e != nil {
            convoToolEmit(nil, e)
        }
        out = out[:n-1]
    }

    switch len(out) {
    case 0:
        convoToolEmit(nil, nil)
    case 1:
        convoToolEmit(out[0].Interface(), nil)
    default:
        values := make([]any, len(out))
        for i, v := range out {
            values[i] = v.Interface()
        }
        convoToolEmit(values, nil)
    }
}
`,
        });
    }
}
