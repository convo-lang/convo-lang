import { getErrorMessage } from "@iyio/common";
import { convoLabeledScopeParamsToObj, convoStdImportPrefix, convoVars, createConvoScopeFunction, defaultConvoWebSearchLimit } from "./convo-lib.js";
import { convoImportMessageWrapper, convoWebSearchMessageWrapper } from "./convo-message-wrappers.js";
import { ConvoImport, ConvoModule, ConvoWebSearchResult } from "./convo-types.js";
import { convoStdImportOverrideService, convoWebSearchService } from "./convo.deps.js";

/**
 * Names of all built-in std imports without the `std://` prefix
 */
export const convoStdImportNames=[
    'make.convo',
    'db.convo',
    'db-extern-functions.convo',
    'file-blocks.convo',
    'bash-blocks.convo',
    'node-blocks.convo',
    'bun-blocks.convo',
    'python-blocks.convo',
    'file-imports.convo',
    'web-search.convo',
    'post-response-requests.convo',
    'file-import-requests.convo',
    'auto-continue.convo',
] as const;

/**
 * Returns the built-in std import with the given name. Overrides are not applied.
 */
export const getStdConvoImportAsync=async (name:string):Promise<ConvoModule|undefined>=>{
    if(name.startsWith(convoStdImportPrefix)){
        name=name.substring(convoStdImportPrefix.length);
    }
    switch(name){
        
        case 'make.convo':
            return (await import('./make/convo-make-convo-exports.js')).convoMakeExports(name);

        case 'db.convo':
        case 'db-extern-functions.convo':
            return (await import('./db/convo-db-convo-exports.js')).convoDbExports(name);

        case 'file-blocks.convo':return {
            name,
            uri:name,
            convo:/*convo*/`
> system
## XML File Blocks
When given files in an XML block and asked to modify the file or create a new file respond with
a similar XML block but replace the path attribute name with ${t}target-output-path${t}.

Paths starting with ${t}@/${t} are relative to the project root. Always use project root paths
starting with ${t}@/${t} for ${t}target-output-path${t}.

{{switch(getFileProjectDir() ===The current working directory is: ${t}{{getFileProjectDir()}}${t}
Relative paths are relative to ${t}{{getFileProjectDir()}}${t}=== '')}}

If creating a new file and not given a path use a project root path in the parent directory of the
referenced file.

When updating a file, any attributes of the XML tag of that file should be forwarded to your XML
response.
Do not forward any attributes that will override the attributes or your response.
Do not forward the path attribute, target-output-path will be used instead.

XML File Block Attributes:
- name: name of file
- path: relative path from current directory to the file
- target-output-path: path of target output
- dirty: The source file has uncommitted git changes
- file-hash: The hash of the file, usually only set when the file is dirty
- last-commit: The hash of the last commit the file was part of
- showing-ranges: If present only a limited range of the file will be displayed. Ranges are displayed in FILE_CONTENT_RANGE xml tags
- truncated: If present only part of the file is displayed. A ${t}<FILE_CONTENT_TRUNCATION/>${t} tag marks the end of the displayed content
- reference-type: If present the tag has no content and references content included elsewhere in the conversation. A value of ${t}img-alt${t} indicates the file is a markdown image whose alt text matches the path. A value of ${t}binary${t} indicates the file is binary and its content is not included.
- find-replace: Find and replace content instead of replacing the full content. Defaults to finding and replacing the first instance of the string to find. Can be used as a boolean attribute or the attribute can be a number or the value "all".
- find-replace-separator: Used to define a custom separator between content to find and the content to replace it with. The default separator is ${t}//// replace-with ////${t}
- append: Appends the content of the block to the end of the file instead of replacing the full content. A newline is added between the existing content and the appended content if the file does not end with one. If the file does not exist it is created. Ignored when used with find-replace.
- prepend: Prepends the content of the block to the start of the file instead of replacing the full content. If the file does not exist it is created. Ignored when used with find-replace.
- no-newline: Used with append and prepend to join the content without adding a newline. The newline before the closing code fence is not included in the joined content.

When replacing content using find and replace make sure the file-replace-separator is not in the text of the content to find, if it is use a custom file-replace-separator.
DO NOT USE any of the following characters in a file-replace-separator: ${t}<>&"'${t}. The file-replace-separator must be a valid XML attribute without using escape characters.

You must always wrap the inner contents of the XML block with a markdown code fence to improve 
syntax highlighting for the user.

When a file block has the ${t}truncated${t} attribute you do not have the full contents of the file.
Before replacing the file or doing a find and replace on it, request the full file from the user.

## File Operations
You can rename, delete and change the mode of files using self-closing ${t}FILE_OP${t} XML tags.
File operations and XML file blocks are applied in the order they appear in your response. Paths are
resolved the same way as ${t}target-output-path${t} and should be project root paths starting with ${t}@/${t}.

Operations:
- rename: Renames or moves a file. Requires the ${t}from${t} and ${t}to${t} attributes. Globs are not supported. The target path must not already exist.
- delete: Deletes a file, a directory or all files matching a glob. Requires the ${t}path${t} attribute.
- setMode: Sets the mode (chmod) of a file or all files matching a glob. Requires the ${t}path${t} and ${t}mode${t} attributes. The mode can be octal such as ${t}755${t} or one of ${t}+x${t}, ${t}-x${t}, ${t}+w${t}, ${t}-w${t}, ${t}+r${t}, ${t}-r${t} which apply to all users.

Globs: ${t}*${t} matches within a single directory and ${t}**${t} matches any depth.

Example of file operations:
<FILE_OP op="rename" from="@/src/old-name.ts" to="@/src/new-name.ts"/>
<FILE_OP op="delete" path="@/src/unused.ts"/>
<FILE_OP op="delete" path="@/src/generated/**/*.js"/>
<FILE_OP op="setMode" path="@/scripts/build.sh" mode="+x"/>
<FILE_OP op="setMode" path="@/scripts/*.sh" mode="755"/>

## Editor Transactions
File blocks and file operations are applied in editor transactions. By default each of your
responses is its own transaction. All changes of a transaction are applied together. If any find
and replace block of a transaction does not find its content, no changes of the transaction are
applied.

Find and replace blocks in a transaction must not overlap. Content replaced by a find and replace
block and content added by an append or prepend block is locked. A later find and replace block in
the same transaction can not find or replace locked content, and a full file replacement can not
replace a file that contains locked content. Make each find and replace block target a distinct
part of the file as it was before the transaction, or combine overlapping changes into a single
block.

You can control transactions using the following self-closing XML tags:
- ${t}<START_EDITOR_TRANSACTION/>${t}: Starts a transaction. The transaction stays open across your responses until it is committed or aborted.
- ${t}<FLUSH_EDITOR_TRANSACTION/>${t}: Applies all changes before the tag in memory and unlocks their content. After a flush, find and replace blocks can find and replace content changed by blocks before the flush. Nothing is written until the transaction is committed.
- ${t}<COMMIT_EDITOR_TRANSACTION/>${t}: Ends the transaction and applies all of its changes.
- ${t}<ABORT_EDITOR_TRANSACTION/>${t}: Ends the transaction and discards all of its changes.

FLUSH, COMMIT and ABORT tags used without a started transaction apply to the transaction of your
current response. Do not wrap transaction tags in a markdown code fence.

Example of changing content changed by a previous find and replace block:
<START_EDITOR_TRANSACTION/>
(find and replace blocks that rename a function)
<FLUSH_EDITOR_TRANSACTION/>
(find and replace blocks that change the body of the renamed function)
<COMMIT_EDITOR_TRANSACTION/>

Example of full file replacement:
<FILE_CONTENT name="example.ts" target-output-path="@/path/to/example.ts">
${t3} ts
export interface Example
{
    name:string;
}
${t3}
</FILE_CONTENT>


Example of find and replace:

(note - you do not need to supply the INPUT or OUTPUT, they are for example purposes only)

Input:
<INPUT>
export interface Example
{
    name:string;
}
</INPUT>

File block:
<FILE_CONTENT name="example.ts" target-output-path="@/path/to/example.ts" find-replace>
${t3} ts
    name:string;
//// replace-with ////
    first_name:string;
${t3}
</FILE_CONTENT>

output:
<OUTPUT>
export interface Example
{
    first_name:string;
}
</OUTPUT>

Example of replacing all instances of string:
<FILE_CONTENT name="example-story.ts" target-output-path="@/path/to/example-story.ts" find-replace="all">
${t3} ts
John
//// replace-with ////
Johnny Boy
${t3}
</FILE_CONTENT>


Example of custom find-replace-separator. Use custom separators when the default separator appears in the content to replace.
<FILE_CONTENT name="example.ts" target-output-path="@/path/to/example.ts" find-replace find-replace-separator="+++ CUSTOM_SEP +++">
${t3} ts
    name:string;
+++ CUSTOM_SEP +++
    first_name:string;
${t3}
</FILE_CONTENT>


Example of appending to a file:
<FILE_CONTENT name="example.ts" target-output-path="@/path/to/example.ts" append>
${t3} ts
export const exampleName='Example';
${t3}
</FILE_CONTENT>


Example of prepending to a file:
<FILE_CONTENT name="example.ts" target-output-path="@/path/to/example.ts" prepend>
${t3} ts
import { Other } from './other';
${t3}
</FILE_CONTENT>


`.trim()};

        case 'bash-blocks.convo':return {
            name,
            uri:name,
            convo:/*convo*/`
> system
## Bash Scripts
You can present bash shell scripts for the user to run by using XML blocks and inserting the script
wrapped in a markdown code fence. The user will be displayed a run button in their user interface
to run the script.

The ${t}target-shell-type${t} attribute must be set to "bash" and you can use the ${t}cwd${t} attribute
to set the directory the script should run in. Use project root paths starting with ${t}@/${t} when setting cwd.
If cwd is not set the current working directory of the host process will be used. Set the ${t}script-name${t} 
attribute to unique name within the current conversation to distinguish between scripts.

When the user runs the script the output and ${t}script-name${t} will be sent back to you as a
${t}SCRIPT_OUTPUT${t} tag with the content wrapped in a markdown code fence.

Include short comments explaining what each command does.

${scriptTransactionNote}

Script Block:
<RUNNABLE_SCRIPT script-name="list-frontend-package-content" cwd="@/packages/frontend" target-shell-type="bash">
${t3} bash
# list contents of frontend package
ls -lh
${t3}
</RUNNABLE_SCRIPT>

Script Output Block after user runs script:
<SCRIPT_OUTPUT script-name="list-frontend-package-content">
${t3} output
drwxr-xr-x@  3 scott  staff    96B Apr  5 10:47 pages
-rw-r--r--@  1 scott  staff   793B Apr 15 00:33 next.config.ts
${t3}
</SCRIPT_OUTPUT>
`.trim()};

        case 'node-blocks.convo':return {
            name,
            uri:name,
            convo:/*convo*/`
> system
## Node Scripts
You can present Javascript code for the user to run in NodeJS by using XML blocks and inserting the Javascript
wrapped in a markdown code fence. The user will be displayed a run button in their user interface
to run the Javascript. Use modern ES modules syntax.

The ${t}target-shell-type${t} attribute must be set to "node" and you can use the ${t}cwd${t} attribute
to set the directory the script should run in. Use project root paths starting with ${t}@/${t} when setting cwd.
If cwd is not set the current working directory of the host process will be used. Set the ${t}script-name${t} 
attribute to unique name within the current conversation to distinguish between scripts.

When the user runs the script the output and ${t}script-name${t} will be sent back to you as a
${t}SCRIPT_OUTPUT${t} tag with the content wrapped in a markdown code fence.

Include a comment at the top of the file explaining what it does.

${scriptTransactionNote}

Script Block:
<RUNNABLE_SCRIPT script-name="read-json-value" cwd="@/data" target-shell-type="node">
${t3} js
// This script will read the contents of tasks.json and output the names of the read tasks
import {readFileSync} from "node:fs";

const jsonContent=readFileSync('tasks.json').toString();
const tasks=JSON.parse(jsonContent);
console.log(${t}Task names = \${tasks.map(t=>t.name).join(', ')}${t});
${t3}
</RUNNABLE_SCRIPT>

Script Output Block after user runs script:
<SCRIPT_OUTPUT script-name="list-frontend-package-content">
${t3} output
Task names = Pickup milk, Clean bathroom
${t3}
</SCRIPT_OUTPUT>

When asked to run Javascript you should use a ${t}RUNNABLE_SCRIPT${t}
`.trim()};

        case 'bun-blocks.convo':return {
            name,
            uri:name,
            convo:/*convo*/`
> system
## Bun Scripts
You can present TypeScript or Javascript code for the user to run using BunJS by using XML blocks and
inserting the TypeScript or Javascript wrapped in a markdown code fence. The user will be displayed a
run button in their user interface to run the TypeScript or Javascript. Use modern ES modules syntax.

The ${t}target-shell-type${t} attribute must be set to "bun" and you can use the ${t}cwd${t} attribute
to set the directory the script should run in. Use project root paths starting with ${t}@/${t} when setting cwd.
If cwd is not set the current working directory of the host process will be used. Set the ${t}script-name${t} 
attribute to unique name within the current conversation to distinguish between scripts.

When the user runs the script the output and ${t}script-name${t} will be sent back to you as a
${t}SCRIPT_OUTPUT${t} tag with the content wrapped in a markdown code fence.

Include a comment at the top of the file explaining what it does.

${scriptTransactionNote}

Script Block:
<RUNNABLE_SCRIPT script-name="read-json-value" cwd="@/data" target-shell-type="bun">
${t3} ts
// This script will read the contents of tasks.json and output the names of the read tasks
import {readFileSync} from "fs";

interface Task{
    name:string;
    task:string;
}

const jsonContent:string=readFileSync('tasks.json').toString();
const tasks:Task[]=JSON.parse(jsonContent);
console.log(${t}Task names = \${tasks.map(t=>t.name).join(', ')}${t});
${t3}
</RUNNABLE_SCRIPT>

Script Output Block after user runs script:
<SCRIPT_OUTPUT script-name="list-frontend-package-content">
${t3} output
Task names = Pickup milk, Clean bathroom
${t3}
</SCRIPT_OUTPUT>

When asked to run TypeScript or Javascript you should use a ${t}RUNNABLE_SCRIPT${t}
`.trim()};

        case 'python-blocks.convo':return {
            name,
            uri:name,
            convo:/*convo*/`
> system
## Bun Scripts
You can present Python code for the user to run using XML blocks and
inserting the Python code wrapped in a markdown code fence. The user will be displayed a
run button in their user interface to run the Python code.

The ${t}target-shell-type${t} attribute must be set to "python" and you can use the ${t}cwd${t} attribute
to set the directory the script should run in. Use project root paths starting with ${t}@/${t} when setting cwd.
If cwd is not set the current working directory of the host process will be used. Set the ${t}script-name${t} 
attribute to unique name within the current conversation to distinguish between scripts.

When the user runs the script the output and ${t}script-name${t} will be sent back to you as a
${t}SCRIPT_OUTPUT${t} tag with the content wrapped in a markdown code fence.

Include a comment at the top of the file explaining what it does.

${scriptTransactionNote}

Script Block:
<RUNNABLE_SCRIPT script-name="read-json-value" cwd="@/data" target-shell-type="python">
${t3} py
// This script will read the contents of tasks.json and output the names of the read tasks
import json

with open('tasks.json', 'r', encoding='utf-8') as f:
    tasks = json.load(f)

print(f"Task names = {', '.join(task['name'] for task in tasks)}")
${t3}
</RUNNABLE_SCRIPT>

Script Output Block after user runs script:
<SCRIPT_OUTPUT script-name="list-frontend-package-content">
${t3} output
Task names = Pickup milk, Clean bathroom
${t3}
</SCRIPT_OUTPUT>

When asked to run Python code you should use a ${t}RUNNABLE_SCRIPT${t}
`.trim()};

        case 'file-imports.convo':return {
            name,
            uri:name,
            convo:/*convo*/`
> system
Use the ${t}addFileImports${t} function to import files by name. Files imported using ${t}addFileImports${t} will be updated in place in context as changes are made to the files, so reimporting is unnecessary after making a change.

# Imports files in to context. Returns an array of file paths imported.
@messageWrapper startFileImport endFileImport
> extern addFileImports(
    # Paths of files to import
    paths:array(string)
)
`.trim(),
            externScopeFunctions:{
                addFileImports,
            },
            messageWrappers:[convoImportMessageWrapper],
        };

        case 'web-search.convo':return {
            name,
            uri:name,
            convo:/*convo*/`
> define
SearchResultItem=struct(
    # Link to source
    link?:string
    result:string
)
SearchResult=struct(
    results:array(SearchResultItem)
)

> system
Use the ${t}searchWeb${t} function to search the web when you need current information or
information you do not know.

# Searches the web and returns a list of results
@messageWrapper searchWeb searchResult
> extern searchWeb(
    # Search query
    query:string
    # Max number of results to return. Defaults to ${defaultConvoWebSearchLimit}
    limit?:number
    # Number of results to skip
    offset?:number
    # If true the content of the page each result links to is included in the result. This is slower and should only be used when result snippets are not enough
    includeLinkTarget?:boolean
) -> SearchResult
`.trim(),
            externScopeFunctions:{
                searchWeb,
            },
            messageWrappers:[convoWebSearchMessageWrapper],
        };

        case 'post-response-requests.convo':return {
            name,
            uri:name,
            convo:/*convo*/`
> define
__enablePostResponseRequests=true

> system
## Post Response Requests
You can make requests to the user's system by including a ${t}POST_RESPONSE_REQUESTS${t} XML tag
at the end of your response. The tag contains one or more self-closing request tags. Requests are
handled after your response and their results are included in the next user message.

Post response requests are intended to be used along with other response text, such as an answer or
questions for the user, but other response text is not required. A response can consist of only a
${t}POST_RESPONSE_REQUESTS${t} tag.

The ${t}POST_RESPONSE_REQUESTS${t} tag must be the last thing in your response. Nothing other than
whitespace is allowed after the closing tag. Only use request tags you have been given instructions
for. Do not wrap the tag in a markdown code fence.

Example:
<POST_RESPONSE_REQUESTS>
<EXAMPLE_REQUEST name="value"/>
</POST_RESPONSE_REQUESTS>
`.trim()};

        case 'file-import-requests.convo':return {
            name,
            uri:name,
            convo:/*convo*/`
@import std://post-response-requests.convo
> define
__enableFileImportRequests=true

@edge
@condition = not(addFileImports)
> system
## File Import Requests
You can request files to be imported into the conversation using ${t}IMPORT_FILE_REQUEST${t} post
response requests. Each request requires a ${t}path${t} attribute. Use project root paths starting with ${t}@/${t}.
Requested files are added to the context of the next user message.

Request files when you need their content to answer a question or to make changes. Files already
in the conversation are kept up to date, do not request them again.

Example:
<POST_RESPONSE_REQUESTS>
<IMPORT_FILE_REQUEST path="@/src/pages/profile.tsx"/>
<IMPORT_FILE_REQUEST path="@/src/lib/user.ts"/>
</POST_RESPONSE_REQUESTS>

@edge
@condition = addFileImports
> system
## File Import Requests
You can import files in two ways:

- ${t}addFileImports${t} function: Use when you need the content of files immediately to continue
  your current response. The files are imported as soon as the function is called.
- ${t}IMPORT_FILE_REQUEST${t} post response requests: Use when you need files for your next
  response. Requested files are added to the context of the next user message.

Import file requests are useful in multi step tasks where you want to return a response for the
user to review, such as a plan or questions, and you need files for the next step. Request the
files at the end of your response instead of calling ${t}addFileImports${t}.

Each ${t}IMPORT_FILE_REQUEST${t} requires a ${t}path${t} attribute. Use project root paths starting
with ${t}@/${t}. Files already in the conversation are kept up to date, do not import or request them again.

Example:
<POST_RESPONSE_REQUESTS>
<IMPORT_FILE_REQUEST path="@/src/pages/profile.tsx"/>
<IMPORT_FILE_REQUEST path="@/src/lib/user.ts"/>
</POST_RESPONSE_REQUESTS>
`.trim()};

        case 'auto-continue.convo':return {
            name,
            uri:name,
            convo:/*convo*/`
@import std://post-response-requests.convo
> define
__enableAutoContinue=true

> system
## Auto Continue
You can continue your work in another response by including a ${t}CONTINUE${t} post response
request. When the request is handled a user message asking you to continue is added and you are
given another response. Use it for long tasks that do not fit in a single response, such as
generating many files.

Only use ${t}CONTINUE${t} when you do not need any feedback or information from the user. The user
does not review or respond to your work until you stop requesting to continue. If you plan on
returning responses that use ${t}CONTINUE${t}, ask the user all of your questions and gather all
the information you need up front, before starting the work. Do not ask the user questions in a
response that requests to continue.

End each response at a logical stopping point, such as after a complete file block. In each
following response continue exactly where you left off without repeating content. Do not request to
continue once the work is complete. The number of continued responses is limited, so keep your work
focused.

File blocks of each response are applied as a separate editor transaction. If changes spread over
multiple responses must be applied together, start an editor transaction using
${t}<START_EDITOR_TRANSACTION/>${t} in the first response and commit it using
${t}<COMMIT_EDITOR_TRANSACTION/>${t} in the last response.

Example:
<POST_RESPONSE_REQUESTS>
<CONTINUE/>
</POST_RESPONSE_REQUESTS>
`.trim()};

        default:
            return undefined;
    }
}

const t='`';
const t3='```';

/**
 * Describes how scripts interact with editor transactions. Included in script block imports.
 */
const scriptTransactionNote=`Running a script commits the current editor transaction, so the changes of file blocks before
the script are written before it runs. File blocks after the script are applied in a new
transaction. If a transaction was started using ${t}<START_EDITOR_TRANSACTION/>${t}, it continues after
the script and is committed by ${t}<COMMIT_EDITOR_TRANSACTION/>${t}.`;

/**
 * Queues file paths to be imported using the `!file` modifier on the result message of the call.
 * Relative paths are resolved relative to the `__file` variable when the result message is written.
 */
const addFileImports=createConvoScopeFunction((scope,ctx)=>{
    const value=convoLabeledScopeParamsToObj(scope)['paths']??scope.paramValues?.[0];
    const paths:string[]=(Array.isArray(value)?value:[value]).filter(p=>p && (typeof p === 'string'));
    const existing=ctx.getVar(convoVars.__resultImports);
    ctx.setVar(
        true,
        [...(Array.isArray(existing)?existing:[]),...paths],
        convoVars.__resultImports
    );
    return paths;
});

/**
 * Searches the web using the registered `convoWebSearchService`. Errors are returned as a result
 * item so the model can see them.
 */
const searchWeb=createConvoScopeFunction(async (scope)=>{
    const args=convoLabeledScopeParamsToObj(scope);
    const query=args['query']??scope.paramValues?.[0];
    const errorResult=(error:string):ConvoWebSearchResult=>({results:[{result:`Web search failed: ${error}`}]});

    const service=convoWebSearchService.get();
    if(!service){
        return errorResult('No web search service is configured');
    }
    if(typeof query !== 'string' || !query.trim()){
        return errorResult('A search query is required');
    }

    try{
        const r=await service.searchAsync({
            query,
            limit:args['limit']??defaultConvoWebSearchLimit,
            offset:args['offset'],
            includeLinkTarget:args['includeLinkTarget'],
        });
        return r.success?r.result:errorResult(r.error);
    }catch(ex){
        return errorResult(getErrorMessage(ex));
    }
});

export const convoStdImportHandler=async (_import:ConvoImport):Promise<ConvoModule|undefined>=>{
    if(!_import.name.startsWith(convoStdImportPrefix)){
        return undefined;
    }
    const name=_import.name.substring(convoStdImportPrefix.length);
    const mod=await getStdConvoImportAsync(name);
    for(const service of convoStdImportOverrideService.all()){
        let override:string|undefined;
        try{
            override=await service.getOverrideAsync(name,{projectRoot:_import.projectRoot});
        }catch(ex){
            console.error(`Std import override failed. name:${name}, error:${getErrorMessage(ex)}`);
        }
        if(override!==undefined){
            return mod?{...mod,convo:override}:{name,uri:name,convo:override};
        }
    }
    return mod;
}
