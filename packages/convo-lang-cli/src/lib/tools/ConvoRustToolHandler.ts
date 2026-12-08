import type { ConvoToolCall, ConvoToolLanguageHandler } from "@convo-lang/convo-lang";
import { escapeRegex } from "@iyio/common";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { createConvoToolOutputTag, getConvoToolOutputResult, requireConvoToolCommandAsync, runConvoToolProcessAsync } from "../convo-tool-runner.js";

/**
 * Max number of characters of compiler output included in error messages
 */
const maxErrorOutputLength=2000;

const rustNameReg=/^[A-Za-z_]\w*$/;
const rustInts=['i8','i16','i32','i64','i128','isize','u8','u16','u32','u64','u128','usize'];
const rustFloats=['f32','f64'];

interface RustParam
{
    name:string;
    type:string;
}

interface RustSignature
{
    isPub:boolean;
    isAsync:boolean;
    params:RustParam[];
    returnType:string;
}

interface RustArg
{
    decl:string;
    pass:string;
}

/**
 * Splits a value by a separator that is not nested in brackets
 */
const splitTopLevel=(value:string,sep:string):string[]=>{
    const parts:string[]=[];
    let depth=0;
    let start=0;
    for(let i=0;i<value.length;i++){
        const c=value[i];
        if(c==='(' || c==='[' || c==='<' || c==='{'){
            depth++;
        }else if(c===')' || c===']' || c==='}' || (c==='>' && value[i-1]!=='-')){
            depth--;
        }else if(c===sep && !depth){
            parts.push(value.substring(start,i));
            start=i+1;
        }
    }
    parts.push(value.substring(start));
    return parts.map(p=>p.trim()).filter(p=>p);
}

const parseRustType=(type:string):{name:string,args:string[]}=>{
    const t=type.trim();
    const i=t.indexOf('<');
    if(i===-1 || !t.endsWith('>')){
        return {name:t.split('::').pop()??t,args:[]};
    }
    return {
        name:t.substring(0,i).trim().split('::').pop()??'',
        args:splitTopLevel(t.substring(i+1,t.length-1),','),
    };
}

/**
 * Finds the signature of a function. Undefined is returned if the function is not found.
 */
const getRustSignature=(source:string,name:string):RustSignature|undefined=>{
    const match=new RegExp(
        `(?<pub>\\bpub(?:\\([^)]*\\))?\\s+)?(?:const\\s+)?(?<isAsync>async\\s+)?(?:unsafe\\s+)?(?:extern\\s+"[^"]*"\\s+)?\\bfn\\s+${
            escapeRegex(name)
        }\\s*(?:<[^>(]*>)?\\s*\\(`
    ).exec(source);
    if(!match){
        return undefined;
    }

    const start=match.index+match[0].length;
    let end=start;
    let depth=1;
    for(;end<source.length && depth>0;end++){
        const c=source[end];
        if(c==='('){
            depth++;
        }else if(c===')'){
            depth--;
        }
    }
    if(depth>0){
        return undefined;
    }

    const params:RustParam[]=[];
    for(const p of splitTopLevel(source.substring(start,end-1),',')){
        const m=/^(?:mut\s+)?(?<name>\w+)\s*:\s*(?<type>[\s\S]+)$/.exec(p);
        if(!m){
            throw new Error(`Unsupported parameter in Rust function ${name} - ${p}`);
        }
        params.push({name:m.groups?.['name']??'',type:(m.groups?.['type']??'').trim()});
    }

    const returnType=(/^\s*->\s*([^{;]*)/.exec(source.substring(end))?.[1]??'').split(/\bwhere\b/)[0]?.trim()??'';

    return {
        isPub:match.groups?.['pub']?true:false,
        isAsync:match.groups?.['isAsync']?true:false,
        params,
        returnType,
    };
}

const escapeRustChar=(c:string,quote:string):string=>{
    const code=c.codePointAt(0)??0;
    return (
        (c===quote || c==='\\')?
            `\\${c}`
        :(code<0x20 || code===0x7f)?
            `\\u{${code.toString(16)}}`
        :
            c
    );
}

const toRustString=(value:string):string=>`"${[...value].map(c=>escapeRustChar(c,'"')).join('')}"`;

const requireRustString=(value:any,label:string):string=>{
    if(typeof value !== 'string'){
        throw new Error(`Argument ${label} must be a string`);
    }
    return value;
}

/**
 * Converts a JSON value to a Rust literal of the given type
 */
const toRustLiteral=(value:any,type:string,label:string):string=>{
    const {name,args}=parseRustType(type);

    if(name==='Option' && args.length===1){
        return (value===undefined || value===null)?'None':`Some(${toRustLiteral(value,args[0]??'',label)})`;
    }

    if(value===undefined || value===null){
        throw new Error(`Missing value for argument ${label}`);
    }

    if(rustInts.includes(name)){
        if(typeof value !== 'number' || !Number.isInteger(value) || (name.startsWith('u') && value<0)){
            throw new Error(`Argument ${label} must be ${name.startsWith('u')?'a non-negative integer':'an integer'}`);
        }
        return BigInt(value).toString();
    }

    if(rustFloats.includes(name)){
        if(typeof value !== 'number' || !isFinite(value)){
            throw new Error(`Argument ${label} must be a finite number`);
        }
        const s=String(value);
        return /[.eE]/.test(s)?s:`${s}.0`;
    }

    switch(name){

        case 'bool':
            if(typeof value !== 'boolean'){
                throw new Error(`Argument ${label} must be a boolean`);
            }
            return value?'true':'false';

        case 'String':
            return `${toRustString(requireRustString(value,label))}.to_string()`;

        case 'str':
            return toRustString(requireRustString(value,label));

        case 'char':{
            const chars=[...requireRustString(value,label)];
            if(chars.length!==1){
                throw new Error(`Argument ${label} must be a single character`);
            }
            return `'${escapeRustChar(chars[0]??'',"'")}'`;
        }

        case 'Vec':
            if(!Array.isArray(value)){
                throw new Error(`Argument ${label} must be an array`);
            }
            return `vec![${value.map((v,i)=>toRustLiteral(v,args[0]??'',`${label}[${i}]`)).join(', ')}]`;
    }

    throw new Error(
        `Unsupported Rust type ${type} for argument ${label}. `+
        'Supported types are numbers, bool, char, String, &str, Vec and Option'
    );
}

/**
 * Creates the declaration of a local variable holding an argument and the expression used to
 * pass the variable to the function
 */
const createRustArg=(param:RustParam,value:any,index:number):RustArg=>{
    const varName=`convo_arg_${index}`;
    const ref=/^&\s*(?:'\w+\s+)?(?<isMut>mut\s+)?(?<type>[\s\S]*)$/.exec(param.type);
    if(ref?.groups?.['isMut']){
        throw new Error(`Mutable reference parameters are not supported - ${param.name}:${param.type}`);
    }
    const type=ref?(ref.groups?.['type']??'').trim():param.type;
    const slice=/^\[([\s\S]*)\]$/.exec(type);
    const valueType=slice?`Vec<${slice[1]}>`:type;
    const isStr=ref && type==='str';
    return {
        decl:`let ${varName}:${isStr?'&str':valueType}=${toRustLiteral(value,valueType,param.name)};`,
        pass:(ref && !isStr)?`&${varName}`:varName,
    };
}

/**
 * Trait and implementations used to write the result of the function as JSON
 */
const rustJsonSupport=String.raw`fn convo_tool_escape(s: &str) -> String {
    let mut out = String::from("\"");
    for c in s.chars() {
        match c {
            '"' => out.push_str("\\\""),
            '\\' => out.push_str("\\\\"),
            '\n' => out.push_str("\\n"),
            '\r' => out.push_str("\\r"),
            '\t' => out.push_str("\\t"),
            c if (c as u32) < 0x20 => out.push_str(&format!("\\u00{:02x}", c as u32)),
            c => out.push(c),
        }
    }
    out.push('"');
    out
}

trait ConvoToolJson {
    fn convo_tool_json(&self) -> String;
}

macro_rules! convo_tool_json_display {
    ($($t:ty),*) => {
        $(impl ConvoToolJson for $t {
            fn convo_tool_json(&self) -> String { self.to_string() }
        })*
    };
}
convo_tool_json_display!(i8, i16, i32, i64, i128, isize, u8, u16, u32, u64, u128, usize, bool);

macro_rules! convo_tool_json_float {
    ($($t:ty),*) => {
        $(impl ConvoToolJson for $t {
            fn convo_tool_json(&self) -> String {
                if self.is_finite() { self.to_string() } else { String::from("null") }
            }
        })*
    };
}
convo_tool_json_float!(f32, f64);

impl ConvoToolJson for str {
    fn convo_tool_json(&self) -> String { convo_tool_escape(self) }
}

impl ConvoToolJson for String {
    fn convo_tool_json(&self) -> String { convo_tool_escape(self) }
}

impl ConvoToolJson for char {
    fn convo_tool_json(&self) -> String { convo_tool_escape(&self.to_string()) }
}

impl ConvoToolJson for () {
    fn convo_tool_json(&self) -> String { String::from("null") }
}

impl<T: ConvoToolJson + ?Sized> ConvoToolJson for &T {
    fn convo_tool_json(&self) -> String { (**self).convo_tool_json() }
}

impl<T: ConvoToolJson> ConvoToolJson for [T] {
    fn convo_tool_json(&self) -> String {
        format!("[{}]", self.iter().map(|v| v.convo_tool_json()).collect::<Vec<String>>().join(","))
    }
}

impl<T: ConvoToolJson> ConvoToolJson for Vec<T> {
    fn convo_tool_json(&self) -> String { ConvoToolJson::convo_tool_json(self.as_slice()) }
}

impl<T: ConvoToolJson> ConvoToolJson for Option<T> {
    fn convo_tool_json(&self) -> String {
        match self {
            Some(v) => v.convo_tool_json(),
            None => String::from("null"),
        }
    }
}

impl<A: ConvoToolJson, B: ConvoToolJson> ConvoToolJson for (A, B) {
    fn convo_tool_json(&self) -> String {
        format!("[{},{}]", self.0.convo_tool_json(), self.1.convo_tool_json())
    }
}`;

const rustEmitOk=String.raw`convo_tool_emit(format!("{{\"result\":{}}}", ConvoToolJson::convo_tool_json(&convo_result)));`;

const rustEmitResult=String.raw`match convo_result {
        Ok(v) => convo_tool_emit(format!("{{\"result\":{}}}", ConvoToolJson::convo_tool_json(&v))),
        Err(e) => convo_tool_emit(format!("{{\"error\":{}}}", convo_tool_escape(&e.to_string()))),
    }`;

const createRustWrapper=(tag:string,sourcePath:string,name:string,args:RustArg[],returnType:string):string=>{
    const isResult=parseRustType(returnType).name==='Result';
    return String.raw`#![allow(warnings)]

#[path = ${JSON.stringify(sourcePath.replace(/\\/g,'/'))}]
mod convo_tool_source;

${rustJsonSupport}

fn convo_tool_emit(json: String) {
    println!("\n{}{}", ${JSON.stringify(tag)}, json);
    std::process::exit(0);
}

fn main() {
    ${args.map(a=>a.decl).join('\n    ')}
    let convo_result = convo_tool_source::${name}(${args.map(a=>a.pass).join(', ')});
    ${isResult?rustEmitResult:rustEmitOk}
}
`;
}

/**
 * Imports Rust functions using the `!tools` modifier. Functions must be declared `pub`. A wrapper
 * that includes the file as a module is compiled with rustc for each call. Arguments are
 * converted to Rust literals using the parameter types of the function so no crates are required.
 *
 * Supported parameter types are integers, floats, bool, char, String, &str, &String, &[T],
 * &Vec<T>, Vec<T> and Option<T>. Return types can also be (), 2-tuples and Result<T, E> where E
 * implements Display. Async functions are not supported.
 */
export class ConvoRustToolHandler implements ConvoToolLanguageHandler
{
    public readonly language='rust';

    public readonly extensions=['.rs'];

    public readonly lineComments=['///','//'];

    public readonly blockComment={open:'/*',close:'*/'};

    public readonly functionPattern=/^pub(?:\([^)]*\))?[ \t]+(?:const[ \t]+)?(?:async[ \t]+)?(?:unsafe[ \t]+)?fn[ \t]+(?<name>[A-Za-z_]\w*)[ \t]*[(<]/;

    public async callFunctionAsync(call:ConvoToolCall):Promise<any>
    {
        if(!rustNameReg.test(call.functionName)){
            throw new Error(`Invalid Rust function name - ${call.functionName}`);
        }
        const rustc=await requireConvoToolCommandAsync('Rust',['rustc']);
        const sourcePath=resolve(call.filePath);
        const sourceDir=dirname(sourcePath);

        const signature=getRustSignature(await readFile(sourcePath,'utf8'),call.functionName);
        if(!signature){
            throw new Error(`Unable to find the signature of Rust function ${call.functionName} in ${call.filePath}`);
        }
        if(!signature.isPub){
            throw new Error(`Rust tool function ${call.functionName} must be declared pub`);
        }
        if(signature.isAsync){
            throw new Error(`Rust tool function ${call.functionName} can not be async`);
        }
        const args=signature.params.map((p,i)=>createRustArg(p,call.args[i],i));

        const tag=createConvoToolOutputTag();
        const dir=await mkdtemp(join(tmpdir(),'convo-tool-rs-'));
        try{
            const wrapperPath=join(dir,'wrapper.rs');
            const binPath=join(dir,process.platform==='win32'?'wrapper.exe':'wrapper');
            await writeFile(wrapperPath,createRustWrapper(tag,sourcePath,call.functionName,args,signature.returnType));

            const build=await runConvoToolProcessAsync({
                command:rustc,
                args:['--edition','2021','-o',binPath,wrapperPath],
                cwd:sourceDir,
                cancelToken:call.cancelToken,
            });
            if(build.exitCode!==0){
                throw new Error(
                    `Unable to compile Rust function ${call.functionName} from ${call.filePath}\n${
                        build.stderr.trim().slice(-maxErrorOutputLength)
                    }`
                );
            }

            const r=await runConvoToolProcessAsync({
                command:binPath,
                cwd:call.cwd??sourceDir,
                cancelToken:call.cancelToken,
            });
            return getConvoToolOutputResult(call.functionName,r,tag);
        }finally{
            await rm(dir,{recursive:true,force:true}).catch(()=>{/* */});
        }
    }
}
