# Convo-Lang
The language of AI, and a Human Harness for building with it.

> Convo-Lang is the manual transmission of the AI world. You are in full control.

![convo](https://raw.githubusercontent.com/convo-lang/convo-lang/refs/heads/main/assets/vscode-demo.gif)

**Learn Convo-Lang with Live Demos** - [https://learn.convo-lang.ai](https://learn.convo-lang.ai)

**GitHub** - [https://github.com/convo-lang/convo-lang](https://github.com/convo-lang/convo-lang)

**NPM** - [https://www.npmjs.com/package/@convo-lang/convo-lang](https://www.npmjs.com/package/@convo-lang/convo-lang)

**VSCode Marketplace** - [https://marketplace.visualstudio.com/items?itemName=iyio.convo-lang-tools](https://marketplace.visualstudio.com/items?itemName=iyio.convo-lang-tools)


## The Human Harness

AI can write most of your code now. The real question is who is steering.

Most agentic tools answer that by moving you out of the way. You type a request into a prompt
box, an automated agent loop explores your repo, decides what matters, edits files and runs
commands, and you review whatever comes out the other side. For a quick prototype that can be
fine. When you are shipping a real product, with real requirements, legacy code and a client who
has opinions about what they are paying for, "something that works" is not the bar.

Convo-Lang is a Human Harness. Instead of hiding the conversation behind a single input, the
entire conversation lives in a plain text `.convo` file that you edit like any other source file.
System prompts, context, your messages, the model's responses, tool calls and script output are
all readable text. You choose the context, you decide when the model runs, and with the
[VSCode extension](./packages/convo-lang-tools/README.md) nothing touches your project until you
have reviewed it.

Underneath, Convo-Lang is a language and runtime. The same `.convo` files that drive the editor
can be run from the CLI or loaded into JavaScript, TypeScript and Python applications.


## Index
- [The Human Harness](#the-human-harness)
- [Why an Editor Instead of a Prompt Box or TUI](#why-an-editor-instead-of-a-prompt-box-or-tui)
- [Human Harness Principles](#human-harness-principles)
- [Isn't a Human in the Loop Slower?](#isnt-a-human-in-the-loop-slower)
- [Your Harness Is Plain Text](#your-harness-is-plain-text)
- [What is Convo-Lang?](#what-is-convo-lang)
- [Quick Start](#quick-start)
- [Convo-Lang at a Glance](#convo-lang-at-a-glance)
- [Project Root and Import Aliases](#project-root-and-import-aliases)
- [Controlling Context with Imports](#controlling-context-with-imports)
- [Standard Imports](#standard-imports)
- [File Blocks, File Operations and Scripts](#file-blocks-file-operations-and-scripts)
- [Message Wrappers and Web Search](#message-wrappers-and-web-search)
- [Images and Binary Files](#images-and-binary-files)
- [Model Support](#model-support)
- [Using Convo-Lang in JavaScript](#using-convo-lang-in-javascript)
- [Using the CLI](#using-the-cli)
- [CLI configuration](#cli-configuration)
- [API Server](#api-server)
- [Quick Start with NextJS](#quick-start-with-nextjs)
- [Ecosystem](#ecosystem)
- [VSCode extension](#vscode-extension)
- [Learn More](#learn-more)
- [IYIO ( eye·o )](#iyio--eyeo-)
- [Contact](#contact)
- [Change Log](#change-log)


## Why an Editor Instead of a Prompt Box or TUI

Most AI tools give you one place to talk to the model: a chat input or a terminal prompt. You write
one message, send it and wait. Gathering context happens before that moment, out of view, and
applying the result happens after it, also out of view. The prompt box is a keyhole.

A full editor turns the keyhole into a workbench.

- Prompts are documents, not one-off commands. Draft a prompt, restructure it, come back to it
  later. Rewrite an earlier message and complete again. Delete a response that went sideways and
  try a different direction.
- You see the whole conversation. System prompts, context files, your messages, the model's
  responses, tool calls and script output are all visible text, not hidden session state.
- You keep your tools. Multi-cursor, find and replace, folding, path autocomplete, split editors
  and keyboard shortcuts all work on prompts the same way they work on code.
- Code reads like code. Fenced code blocks inside prompts are syntax highlighted, so a TypeScript
  interface, a SQL schema or a JSON sample in your message looks the same as it does in its own
  file.
- Context is explicit. The imports at the top of a file define exactly what the model sees. Adding
  or removing a file, a folder or a glob is a one line change.
- Responses are proposals. File changes arrive as blocks you can diff, edit, accept or reject, and
  scripts ask before they run. Nothing touches your project until you say so.
- Work runs in the background. Start a completion, switch files and keep working. Run several
  conversations side by side.
- Conversations are files. Fork them, template them, search them, diff them and commit them next
  to the code they produced, so the reasoning behind every change lives in git with the change.
- There is no lock-in. A `.convo` file is plain text. Read it anywhere, run it from the CLI or load
  it from a JavaScript or TypeScript application.

Writing a prompt that describes a data structure is as comfortable as writing the code itself:

~~~convo
> user
Add a bio to the user profile and render it as markdown on the profile page.

``` ts
export interface UserProfile
{
    id:string;
    name:string;
    /**
     * Markdown formatted about section
     */
    bio?:string;
}
```
~~~


## Human Harness Principles

A manual transmission asks more of the driver. It also gives the driver control that an automatic
can't. The Human Harness works the same way. These principles are where that control comes from.

### Ask before building

A model that has to guess fills the gaps with assumptions. The result usually works, but it is
rarely what you had in mind, and fixing it takes more passes.

The recommended setup tells the model to ask numbered, multi-choice questions before it writes any
code. In VSCode, answering takes a minute with `Convo: Answer Questions Split`. If none of the
options fit, say so in plain language and the model follows up.

This matters more than the token cost. After twenty passes on one feature, most people stop
caring about the details and just want it done. Getting the right result on the first pass keeps
you engaged and keeps the product close to your vision.

### You choose the context

Many agentic tools spend a large part of every task exploring the repo, searching for files and
building up context before the real work starts.

You already know how your project is structured. Imports point the model straight at the files,
folders, documentation comments and file lists it needs. There is no exploration step, no tokens
spent searching, and you know exactly what the model saw. If you want the model to pull in more
files on its own, you give it that ability with a standard import. If you don't, it can't.

### Fresh context for every task

Long running sessions grow until a small change is sent along with hundreds of thousands of
tokens of history.

With Convo-Lang, each task starts in its own file that extends a template. The template holds the
stable context, such as system prompts, coding style and project files. The task file holds the
request. When the task is done, extend the template again and start clean. Only continue a
conversation when the next change is closely tied to the last one.

### Your prompts are your source code

When models write most of the code, the prompts are what you write. They hold your requirements,
your decisions and your reasoning.

Commit `.convo` files next to the code they produced. `git log` then shows not only what changed,
but what was asked and which decisions led there. Teammates can read any conversation, continue it
or fork it. For quick edits in a project where you don't want to commit them, keep them in an
ignored folder.

### Review is part of the job

Using AI responsibly for coding means someone understands what ships. File changes arrive as
proposals that you diff, accept or reject in a
[guided review](./packages/convo-lang-tools/README.md#guided-review) before anything is written.
Scripts ask for confirmation before they run.

A quiz mode is planned. Along with its changes, the model will give you a short quiz about what it
changed, so you keep up with large amounts of generated code without reading every line.

### Plain text all the way down

The conversation, the context, the system prompts, the tools and the harness itself are plain
text files on your file system. Read them, edit them, version them and store them however you
like. There is no separate harness application hiding decisions from you.


## Isn't a Human in the Loop Slower?

Per step, yes. An agent loop that never waits for you produces tokens faster than you can answer
questions and review diffs.

Per feature, usually not. Speed that produces the wrong result is spent again on the next pass.
Unattended loops tend to churn: they build, you find what's wrong, they rebuild, and you review it
all again. With the Human Harness the questions are answered up front and each change is reviewed
once. That means fewer cycles, fewer reviews, fewer wasted tokens and a result you have actually
read.

There is also a bigger question: how fast do you really need to move? When code, emails and
documents are generated faster than anyone can read them, the output turns into noise that buries
the signal. You end up with software nobody on the team fully understands.

When you're prototyping or exploring, let it rip. When you're shipping a real product, someone
needs to understand what's going on. The Human Harness keeps that someone you.


## Your Harness Is Plain Text

### Change it while you work

Most harnesses are applications written in a language like TypeScript or Rust. Changing how they
behave means editing their source, rebuilding and restarting, which usually throws away the
session you were in.

With Convo-Lang, your harness is the `.convo` files you write: system prompts, imports, variables,
conditions and functions. Edit a template and the next completion uses it. There is nothing to
build and nothing to restart. Each part of a project can have a harness shaped to the work done
there.

### Function calls instead of servers

MCP servers are great for many things, but for a lot of everyday tools they are overkill.
Convo-Lang shares the philosophy of the Pi harness: extending your harness should be easy. Pi does
this by letting the agent run any shell command. Convo-Lang lets you write dedicated function calls
directly in a convo file using its embedded scripting language and standard library.

For example, this function fetches SVG icons from the Iconify API:

`icons.convo`
```convo
# Return an SVG from the Iconify API
> getIconSvgs(
    # Icons set prefix
    prefix:string

    # Names of icons from set
    names:array(string)
) -> (
    return(httpGetString('https://api.iconify.design/{{prefix}}.json?icons={{aryJoin(names ',')}}.svg'))
)
```

Import it into any template that needs icons:

```convo
@import ../icons.convo
```

The model sees one function with two parameters. It can fetch icons, and nothing else. The request
always goes to the Iconify API, so you get the tool you need without giving the agent general
network or shell access.

The scripting language is meant for templating and small glue functions, not full applications.
When you do want the agent to run arbitrary commands, import `std://bash-blocks.convo`. Scripts
still ask for confirmation before they run. In well defined workflows you usually don't want
arbitrary commands, and with Convo-Lang the tool set stays in your hands.

### Simple software, visible software

For the last decade, web development has piled on frameworks, build steps and dependencies. React
server components and Next.js render pages by rebuilding much of a browser on the server, which is
inefficient and has led to a run of serious security vulnerabilities in server-side rendering. Much
of that complexity was pushed by Vercel, and it made the easiest place to host your application
their platform.

That trend is reversing. Browsers are now so consistent that plain HTML, CSS and JavaScript cover
almost everything a front end needs. Many projects are now a single self-contained HTML file, and
when agents write the code, it is often simpler to have them write the little bit of routing or
templating a project needs than to pull in a framework.

Convo-Lang follows the same direction. It turns an easy to read format into prompts, and models
answer with readable file blocks and scripts instead of JSON objects scattered through tool calls.
Your harness isn't a separate application living somewhere you can't see. It is a set of files in
your project that you fully control.


## What is Convo-Lang?
Convo-Lang is an open source AI-native programming language and runtime for writing prompts,
agents and LLM workflows as plain text.

A `.convo` file stores the whole conversation sent to a model: system messages, user messages,
assistant messages, function definitions, function calls and results. On top of that it adds:

- variables, conditions and an embedded scripting language for templating and glue functions
- typed structs and structured JSON output
- imports for other convo files, project files, globs, URLs and standard libraries
- file blocks, file operations and runnable scripts that models return as readable text
- message wrappers, triggers, transforms, RAG and graph-based routing
- a model-agnostic source format converted to the native request format of each provider

Convo-Lang runs in VSCode, from the command line, and in JavaScript, TypeScript and Python
applications. The ecosystem includes the parser and runtime, a CLI and API server, a VSCode
extension, React UI components, a build system and a database.


## Quick Start

### VSCode

1. Install the extension from the
   [VSCode Marketplace](https://marketplace.visualstudio.com/items?itemName=iyio.convo-lang-tools),
   or search for `convo-lang` in the extensions tab.
2. Open the extension settings and add an API key for OpenAI, OpenRouter, AWS Bedrock or any
   OpenAI compatible provider.
3. Create a file named `hello.convo`:

    ```convo
    > system
    You are a concise engineering assistant.

    > user
    Summarize the tradeoffs between REST and GraphQL.
    ```

4. Press `Ctrl+R` (`Cmd+R` on macOS). The response is appended to the file, followed by a new
   `> user` message.

The [extension README](./packages/convo-lang-tools/README.md) covers templates, answering
questions, reviewing file changes and the rest of the editor workflow.

### CLI

```sh
npm i -g @convo-lang/convo-lang-cli

# Complete hello.convo and write the result back to the same file
convo hello.convo --out .
```

Add your API keys to `~/.config/convo/convo.json`. See [CLI configuration](#cli-configuration).


## Convo-Lang at a Glance

```convo
> define
__model='gpt-4.1'
userName='Ricky'
isMember=true

Planet=struct(
    name:string
    moonCount:number
)

> system
You are a helpful astronomer talking to {{userName}}.

@condition isMember
> system
The user is a paying member. Give detailed answers.

@json Planet[]
> user
List the planets in our solar system
```

- `>` starts a message and names its role.
- `> define` blocks set variables and define types. Variables starting with `__` configure the
  runtime, such as `__model`.
- `{{...}}` embeds expressions in message content.
- Tags starting with `@` add metadata to the message that follows. `@condition` only includes the
  message when the condition is true, and `@json` requests structured output.
- Comments starting with `#` describe functions and parameters to the model. Comments starting
  with `//` are ignored.
- Assigning to a nested path creates any missing objects along the path. Numeric keys create
  arrays. The `setVar` function takes the path as a string, so paths can be built dynamically
  with `{{...}}`.

```convo
> define
users.matt.hobby='base ball'
animals.0={name:'cat'}

adminName='mat'
setVar('admins.{{adminName}}.nickname','Lil Mat')
```

Resulting variables:
```json
{
    "users": {
        "matt": {
            "hobby": "base ball"
        }
    },
    "animals": [
        {
            "name": "cat"
        }
    ],
    "admins": {
        "mat": {
            "nickname": "Lil Mat"
        }
    }
}
```
See the [core developer documentation](./docs/convo-lang.md) and the
[live tutorial](https://learn.convo-lang.ai) for the full language.


## Project Root and Import Aliases

Paths starting with `@/` are relative to the project root. The project root is the directory
containing a `convo-config.json` file. If none is found, the working directory is used. In the
VSCode extension the workspace folder is used.

```convo
@import @/packages/ui/tsconfig.json
@import @(ui)/tsconfig.json
```

Import aliases are defined in `convo-config.json` using `importAliases`. `@(ALIAS_NAME)/` is
replaced by the value of the alias. Alias values must start with `@/` or another alias. Aliases can
reference other aliases up to 20 levels deep. Using an undefined alias is an error.

```json
{
    "importAliases":{
        "ui":"@/packages/ui"
    }
}
```

- To import a file whose path starts with `@`, prefix the path with a dot, such as
  `./@/file-in-folder.js` or `./@(ui)/file-in-folder.js`.
- Imported files are shown to the model with `@/` paths. Files outside the project root use their
  absolute path.
- The `__projectRoot` variable holds the absolute path of the project root.
- `getFileProjectPath()` returns the path of the current convo file as an `@/` path, and
  `getFileProjectDir()` returns its directory.
- The CLI accepts `--project-root` to set the project root. In code, pass a `projectConfig` to the
  `Conversation` constructor or register the `convoProjectConfig` service.


## Controlling Context with Imports

Imports are how you decide what the model sees. A `.convo` file is parsed and merged into the
conversation. Any other file is added as content in a system message. Imports are read every time
the conversation is completed, so the model always sees the current version of each file.

Import paths can be relative to the convo file, project root paths starting with `@/`, alias paths
such as `@(ui)/`, `https://` URLs or `std://` standard imports. In VSCode, Ctrl/Cmd+click a path to
open it.

### Globs

```convo
@import @/src/**/*.ts !file
@import @/docs/*.md
```

- `*` matches within a directory and `**` matches any depth.
- When importing from the file system, globs skip `node_modules`, `.git` and `venv` folders and
  files ignored by git.
- `!includeIgnored` includes git ignored files. Only `.git` folders are skipped.
- Matched files are imported in path order.

### Modifiers

Modifiers follow the path, start with `!` and can be combined.

#### `!file`

```convo
@import @/src/pages/profile-page.ts !file
```

- Wraps each file in a `FILE_CONTENT` tag with `name` and `path` attributes. This is the format
  `std://file-blocks.convo` teaches the model to edit, so use `!file` for files the model may
  change.
- In a git repo, `dirty`, `file-hash` and `last-commit` attributes are added, so the model knows
  the state of each file without running any commands.
- Files matched by a glob are merged into a single message.

#### `!docs`

```convo
@import @/src/**/*.ts !docs
@import @/src/server.ts !docs:3000
```

- Imports only the first documentation comment or front matter of each file, such as a block
  comment, a run of line comments, a Python docstring or YAML front matter. Shebangs and preamble
  lines such as `"use strict"` are skipped.
- Files without documentation are imported up to 1,500 characters, cut at a line break.
  `!docs:3000` changes the limit.
- Truncated files get a `truncated` attribute and a `<FILE_CONTENT_TRUNCATION/>` marker. The model
  is told to request the full file before editing it.
- `!docs` implies `!file`.
- A file imported with `!docs` can still be imported in full later in the same conversation. See
  [Importing a file more than once](#importing-a-file-more-than-once).

A documentation comment is usually all the model needs to know what a file does. Importing the docs
of an entire code base costs a fraction of importing the code.

#### `!range`

```convo
@import @/src/server.ts !file !range:1-80 !range:200-240
@import @/logs/build.log !range:1200
```

- Imports only the given lines. `!range:1200` imports from line 1200 to the end.
- Each range is wrapped in a `FILE_CONTENT_RANGE` tag with the start line, end line and line count
  of the file. Tagged files also get a `showing-ranges` attribute.

#### `!ls`

```convo
@import @/**/* !ls
@import @/src/**/* !ls:100
```

Lists files in a `FILE_LIST` tag in CSV format instead of importing their content. `!ls:100` adds a
head column with the first 100 characters of each file.

~~~xml
<FILE_LIST>
``` csv
path, size, head
@/src/index.html, 2048, "<!DOCTYPE html>\n<html lang=\"en\">"
@/src/lib/user-lib.ts, 4120, "/**\n * Helpers for reading and updating the current user"
```
</FILE_LIST>
~~~

#### `!tree`

```convo
@import @/src/** !tree
```

Displays files as a tree in a `FILE_TREE` tag, rooted at the directory the files share. `!tree:80`
adds the first 80 characters of each file after its size.

~~~xml
<FILE_TREE>
``` txt
@/src
|-- index.html (2kb)
|-- lib
|   +-- user-lib.ts (4kb)
+-- pages
    +-- profile-page.ts (3kb)

2 directories, 3 files
```
</FILE_TREE>
~~~

- `!ls` and `!tree` can be used together. `!tag:NAME` renames the list tag.
- `!file`, `!merge`, `!docs` and ranges are ignored by lists.
- Only the size and head of each file are read, so listing large folders is cheap.

A file list gives the model a map of the whole repo. Combined with docs for one area and full files
for the files being changed, the model knows where everything is without exploring.

#### `!exclude` and `!include`

```convo
// TypeScript docs without tests
@import @/src/**/*.ts !docs !exclude:*.test.ts

// Exclude all tests except the user tests
@import @/src/**/*.ts !file !exclude:*.test.ts !include:user*.test.ts

// Regular expressions start with a slash and can define flags
@import @/src/** !ls !exclude:/\.(png|jpe?g|gif)$/i
```

- Filters match the file name, not the directory, using a star pattern or a regular expression.
- Files start included. Filters are applied in the order they are written and the last matching
  filter wins, so `!include` only brings back files excluded by an earlier `!exclude`.

#### `!raw`

```convo
@import @/design/profile-mockup.png
@import @/assets/logo.svg !raw
```

- Binary files, such as images, are imported as data URLs. Images are added to the conversation as
  markdown images so vision models can see them.
- With `!file` or `!tag`, a reference tag with a `reference-type` attribute is placed where the file
  content would be, so the model knows which image is which file.
- `!raw` imports the file as text instead.

See [Images and Binary Files](#images-and-binary-files).

#### `!template`

```convo
@import ./_frontend.convo !template
```

Marks the file as the template the conversation extends. The file is imported normally and its
path is added to the `__importTemplates` variable. The VSCode extension uses it so that extending a
conversation extends the same template instead of the current conversation.

#### Other modifiers

| Modifier     | Description                                                                                      |
|--------------|--------------------------------------------------------------------------------------------------|
| `!tag:NAME`  | Wraps each file in an XML tag named `NAME`, like `!file` with a custom tag. Implies `!merge`      |
| `!merge`     | Merges the files matched by a glob into a single import                                          |
| `!system`    | Imports only the system messages of a convo file                                                 |
| `!role:NAME` | Sets the role of the message content is imported into. Defaults to `system`                      |
| `as NAME`    | Assigns the content of the file to a variable instead of adding it to context. JSON is parsed     |

### Importing a file more than once

Each import is tracked by its path and its modifiers. A file is only added to the conversation
once for each unique combination, so the same file can be imported again with different modifiers,
and repeating an identical import is ignored.

The key of an import is built from the import path followed by every `!` modifier and its value:

- Modifiers are sorted alphabetically and duplicates are dropped, so the order they are written in
  doesn't matter.
- Modifiers added implicitly, such as the `!merge` added by `!file` and `!tag`, are not part of the
  key.
- `as NAME` is treated as `!assign:NAME`.

| Import                                                  | Key                                          |
|---------------------------------------------------------|----------------------------------------------|
| `@import @/convo/base.convo`                            | `@/convo/base.convo`                         |
| `@import @/convo/base.convo !system`                    | `@/convo/base.convo !system`                 |
| `@import @/convo/base.convo !file`                      | `@/convo/base.convo !file`                   |
| `@import @/src/common-lib.ts !tag:COMMON !file !file`   | `@/src/common-lib.ts !file !tag:COMMON`      |
| `@import @/packages/**/*.ts !tree !tag:PACKAGE_FILES`   | `@/packages/**/*.ts !tag:PACKAGE_FILES !tree`|

For example, a convo file can be imported as convo and later imported again as a `FILE_CONTENT`
block so the model can read it. Before this was supported the second import was ignored.

```convo
@import @/convo/base.convo

> user
Hi

> assistant
Hello

@import @/convo/base.convo !file
> user
Tell me about base.convo
```

- Every modifier is part of the key, including `!range`, `!docs`, `!template` and `!role`. The same
  file can be imported with different ranges or with and without `!docs`.
- Files matched by a glob are tracked separately by file, except when the import is merged by
  `!file`, `!tag`, `!docs`, `!merge` or lists files using `!ls` or `!tree`. Those imports are
  tracked by the glob path, so changing the glob or any modifier imports the files again.

### Imports requested by the model

By default, the model only sees what you import. To let it pull in more files on its own, import
`std://file-imports.convo` or `std://file-import-requests.convo`. Every file it requests is written
to the conversation, so you can see exactly what it added. See
[Standard Imports](#standard-imports).


## Standard Imports

Standard imports are prompts and tools built into Convo-Lang. They start with `std://`.

```convo
@import std://file-blocks.convo
@import std://file-imports.convo
@import std://file-import-requests.convo
```

| Import                                | Description                                                                                       |
|---------------------------------------|---------------------------------------------------------------------------------------------------|
| `std://file-blocks.convo`             | Teaches the model to return file changes as `FILE_CONTENT` blocks and `FILE_OP` file operations   |
| `std://bash-blocks.convo`             | Teaches the model to return bash scripts as `RUNNABLE_SCRIPT` blocks                              |
| `std://node-blocks.convo`             | Same as bash blocks for JavaScript run with NodeJS                                                |
| `std://bun-blocks.convo`              | Same as bash blocks for TypeScript and JavaScript run with Bun                                    |
| `std://python-blocks.convo`           | Same as bash blocks for Python                                                                    |
| `std://file-imports.convo`            | Adds the `addFileImports` function so the model can import files into context while it responds   |
| `std://file-import-requests.convo`    | Lets the model request files with `IMPORT_FILE_REQUEST` post response requests                    |
| `std://post-response-requests.convo`  | Lets the model make requests at the end of its response in a `POST_RESPONSE_REQUESTS` tag         |
| `std://web-search.convo`              | Adds the `searchWeb` function. See [Message Wrappers and Web Search](#message-wrappers-and-web-search) |
| `std://make.convo`                    | Defines the roles and functions used by Convo-Make                                                |
| `std://db.convo`                      | Functions for working with Convo-Db                                                               |
| `std://db-extern-functions.convo`     | Convo-Db functions implemented as extern functions                                                |

### File imports

`addFileImports` takes a list of paths. Each call is written as a `startFileImport` and
`endFileImport` message pair, the files are added as `!file` imports on the result message, and the
completion continues. The model can request files it needs right away without you running anything,
and you can see exactly which files it pulled in.

### Post response requests

Post response requests let the model make requests at the end of its response. Requests are
self-closing tags inside a `POST_RESPONSE_REQUESTS` tag that must end the response.

```convo
> assistant
What features should the page include?

<POST_RESPONSE_REQUESTS>
<IMPORT_FILE_REQUEST path="@/pages/profile.tsx"/>
</POST_RESPONSE_REQUESTS>

@import @/pages/profile.tsx !file
> user
```

With `std://file-import-requests.convo`, each requested file is added as a `!file` import on the
next user message. This lets the model return questions or a plan for you to review and request the
files it needs for the next step in the same response.

- Only requests in the last assistant message are handled.
- Paths outside the project root are written as a commented out import. Set
  `__allowImportRequestAboveRoot` to `true` to allow any path.
- When both file import imports are used, the system prompt tells the model when to use each one.


## File Blocks, File Operations and Scripts

Instead of making every change through tool calls, models return changes as readable XML blocks in
their response. The blocks stay in the conversation as text, so you can read, edit and diff them
before they are applied.

### File blocks

`FILE_CONTENT` blocks contain a `target-output-path` and a fenced code block. A block can replace a
full file:

~~~xml
<FILE_CONTENT name="example.ts" target-output-path="@/src/example.ts">
``` ts
export const value='hello';
```
</FILE_CONTENT>
~~~

Or find and replace text, which keeps edits to large files cheap:

~~~xml
<FILE_CONTENT name="example.ts" target-output-path="@/src/example.ts" find-replace>
``` ts
export const value='hello';
//// replace-with ////
export const value='goodbye';
```
</FILE_CONTENT>
~~~

| Attribute                | Description                                                                                |
|--------------------------|--------------------------------------------------------------------------------------------|
| `find-replace`           | Finds and replaces text. Can be a boolean, a number of matches, or `all`                   |
| `find-replace-separator` | Custom separator between the text to find and its replacement                              |
| `append`                 | Adds the content to the end of the file. The file is created if it doesn't exist           |
| `prepend`                | Adds the content to the start of the file. The file is created if it doesn't exist         |
| `no-newline`             | Joins appended or prepended content without adding a newline                               |

Several find-replace, append and prepend blocks for the same file in one message are applied in
order and combined into one write.

### File operations

Self-closing `FILE_OP` tags rename, delete and change the mode of files.

~~~xml
<FILE_OP op="rename" from="@/src/old-name.ts" to="@/src/new-name.ts"/>
<FILE_OP op="delete" path="@/src/generated/**/*.js"/>
<FILE_OP op="setMode" path="@/scripts/build.sh" mode="+x"/>
~~~

- `rename` requires `from` and `to` and doesn't support globs.
- `delete` and `setMode` paths support globs.
- `mode` can be octal, such as `755`, or `+x`, `-x`, `+w`, `-w`, `+r`, `-r`.

### Runnable scripts

The script block imports teach the model to return `RUNNABLE_SCRIPT` blocks. When a script runs,
its output is sent back as a `SCRIPT_OUTPUT` block in the next user message.

~~~xml
<RUNNABLE_SCRIPT script-name="list-project" cwd="@/" target-shell-type="bash">
``` bash
ls -la
```
</RUNNABLE_SCRIPT>
~~~

`target-shell-type` can be `bash`, `node`, `bun` or `python`.

### Applying blocks

The VSCode extension recognizes all of these blocks. It shows code lenses to diff, write and run
them, a Code Blocks view, and a guided review where you accept or reject each change. See the
[extension README](./packages/convo-lang-tools/README.md#working-with-output-blocks).

From code, parse blocks with `parseConvoCode(source,{enableCodeBlocks:true})`. Each message gets a
`codeBlocks` array, and `applyConvoBlockToContent(content,block)` applies a file block to the
current content of a file.


## Message Wrappers and Web Search

### Message wrappers

Functions tagged with `@messageWrapper {callRole} {resultRole}` are written to the conversation
using custom roles instead of `> call` and `> result` messages. When the conversation is flattened,
the wrapper messages are converted back into a normal function call and result for the model.

Wrappers make tool calls easy to read. For example, a file import is written as:

```convo
> startFileImport
@/src/lib/user-lib.ts

@import @/src/lib/user-lib.ts !file
> endFileImport
```

Wrapper handlers are registered by imported modules. The built-in wrappers are:

| Wrapper                             | Used by                     | Disable with                  |
|-------------------------------------|-----------------------------|-------------------------------|
| `startFileImport` / `endFileImport` | `std://file-imports.convo`  | `__disableImportWrappers`     |
| `searchWeb` / `searchResult`        | `std://web-search.convo`    | `__disableWebSearchWrapper`   |

Set `__disableMessageWrappers` to `true` to write normal call and result messages for all wrappers.

### Web search

```convo
@import std://web-search.convo
```

The model calls `searchWeb` with a query and optional `limit`, `offset` and `includeLinkTarget`
parameters. Each call is written as a `searchWeb` message followed by one `searchResult` message per
result:

```convo
@limit 3
> searchWeb
typescript allman brace formatter

@sourceLink https://example.com/a
> searchResult
Example Title

Snippet text...
```

- `limit` defaults to 5.
- `includeLinkTarget` adds the content of each result page in a `LINK_TARGET_CONTENT` tag.
- When there are no results, a single empty `searchResult` message tagged `@emptySearchResult` is
  written.
- Errors, such as a missing API key, are returned to the model as a result.

Web search uses the `convoWebSearchService`. Convo-Lang includes `FirecrawlConvoWebSearch`, which
uses [Firecrawl](https://firecrawl.dev). The CLI enables it when a Firecrawl API key is configured,
and the VSCode extension uses the `convo.firecrawlApiKey` setting. To use it in your own
application, register the service:

```ts
import { FirecrawlConvoWebSearch, convoWebSearchService } from '@convo-lang/convo-lang';

scope.implementService(convoWebSearchService,()=>new FirecrawlConvoWebSearch({apiKey:process.env['FIRECRAWL_API_KEY']}));
```


## Images and Binary Files

Images are markdown images in message content, usually with data URLs. The image is stored in the
same file as the message and is committed with it.

```convo
> user
The submit button overlaps the footer on mobile. Fix the layout.

![mobile signup screen](data:image/png;base64,iVBORw0KGgo...)
```

Imported binary files are converted to data URLs:

- Images are added as markdown images so vision models can see them.
- With `!file` or `!tag`, a reference tag is placed where the file content would be. Its
  `reference-type` attribute is `img-alt` for images, meaning the image alt text matches the path,
  or `binary` for other binary files.
- `!raw` imports a file as text instead.
- `!ls` and `!tree` list binary files with their size and without reading their content.

Custom conversions can be registered with the `convoDataUrlImportHandler` service. Registered
handlers are used before the built-in image handler.


## Model Support

Convo-Lang works with the following providers. Set the model with the `__model` variable, the
`defaultModel` CLI config option or the `convo.defaultModel` VSCode setting.

- **OpenAI** - https://platform.openai.com/docs/models
- **OpenRouter** - 400+ models including Claude, Gemini, Grok, DeepSeek, Llama, Mistral and
  Qwen - https://openrouter.ai/models
- **AWS Bedrock** - https://aws.amazon.com/bedrock/
- **Local LLMs and OpenAI compatible APIs**, for example:
    - LM Studio - https://lmstudio.ai/docs/app/api/endpoints/openai
    - Ollama - https://ollama.com/blog/openai-compatibility
    - Llama.cpp - https://github.com/ggml-org/llama.cpp/tree/master/tools/server

Run `convo --list-models` to see every registered model.


## Using Convo-Lang in JavaScript
When using Convo-Lang in a TypeScript or JavaScript project, you can use the Convo-Lang conversation engine
through the `convo` template literal or the `Conversation` class directly.

For many cases, the `convo` template literal is the fastest way to get started.

Install the package:
```sh
npm install @convo-lang/convo-lang
```

*(note - syntax highlighting for Convo-Lang embedded in string template literals is provided by the `convo-lang` VSCode extension)*
```js
// example.mjs
import { convo, initConvo } from '@convo-lang/convo-lang';

// Registers completion providers using API keys from environment variables
initConvo();

const planets = await convo`
> system
You are a super smart and funny astronomer that loves making funny quotes

> define
Planet = struct(
    name: string
    moonCount: number
    quote: string
)

@json Planet[]
> user
List the planets in our solar system
`;

console.log(planets);
```

```sh
# Set the OPENAI_API_KEY env var however you see fit
export OPENAI_API_KEY=sk-___YOUR_KEY___

node example.mjs
```

Output:
```json
[
    {
        "name": "Mercury",
        "moonCount": 0,
        "quote": "I'm Mercury. I don't have any moons, but who needs them when you're this close to the Sun? 🍳"
    },
    {
        "name": "Earth",
        "moonCount": 1,
        "quote": "Earth, the only planet with pizza! Oh, and one moon which we keep for dramatic lunar eclipses. 🌕🍕"
    },
    ...
]
```

### Template literals, functions, and typed output
Host values can be interpolated with standard `${...}` syntax, and host functions passed into the
template are registered as extern functions automatically.

Structured output can also be requested and validated using a Zod schema.

```ts
import { convo } from '@convo-lang/convo-lang';
import { z } from 'zod';

const Planet = z.object({
    name: z.string(),
    moons: z.number().int(),
    funFact: z.string(),
});

const planetName = 'Mars';

const planet = await convo`
> system
You are an astronomy assistant

@json ${Planet}
> user
Describe the planet ${planetName}.
`;

console.log('Planet', planet);
```

### The Conversation class
For streaming, event handling, triggers, forks, custom services, or direct runtime control, use the
`Conversation` class directly.

```ts
import { Conversation } from '@convo-lang/convo-lang';

const conversation=new Conversation({
    projectConfig:{path:'/path/to/project'},
});

conversation.append(`
> system
You are a concise engineering assistant.

> user
Summarize the tradeoffs between REST and GraphQL.
`);

const completion=await conversation.completeAsync();
console.log(completion.message?.content);

// The full conversation as convo source
console.log(conversation.convo);
```

![convo](https://raw.githubusercontent.com/convo-lang/convo-lang/refs/heads/main/assets/using-convo-lang-node.png)


## Using the CLI
The Convo CLI executes Convo scripts from the command line and can run an API server.

```sh
npm i -g @convo-lang/convo-lang-cli
```

```sh
# Execute a convo file and print results to stdout
convo talky-time.convo

# Write results to a new file named something.convo
convo talky-time.convo --out something.convo

# Write results back to the source input file for a continuous conversation
convo talky-time.convo --out .
```

### Common CLI workflows
```sh
# Parse a convo file as JSON instead of executing it
convo demo.convo --parse

# Print the flattened message output used for completion
convo demo.convo --print-flat

# Convert a convo file into a provider-specific message format
convo demo.convo --convert

# Start an interactive REPL
convo --repl

# List all registered models
convo --list-models

# Run an API server on port 7222
convo --api --api-cors
```

### CLI Arguments

Arguments marked multi can be used more than once.

#### Input and execution

| Argument          | Multi | Description                                                                      |
|-------------------|-------|----------------------------------------------------------------------------------|
| `--source`        | N     | Path to a source convo file                                                      |
| `--stdin`         | N     | Reads the source from stdin                                                      |
| `--inline`        | N     | Inline convo code                                                                |
| `--source-path`   | N     | Sets or overrides the source path of executed files                              |
| `--prepend`       | N     | Conversation content to prepend to the source                                    |
| `--exe-cwd`       | N     | Working directory used for execution                                             |
| `--allow-exec`    | N     | Controls shell command execution. `disable`, `ask` or `allow`                    |
| `--repl`          | N     | Enters REPL mode for chat                                                        |
| `--cmd-mode`      | N     | Command mode. Function calls are passed through stdin and stdout                 |
| `--graph`         | N     | Runs the conversation as a node graph                                            |
| `--disable-write-graph-on-completion` | N | Doesn't write output after each graph step                          |
| `--parse`         | N     | Parses the convo code and outputs JSON instead of executing it                   |
| `--parse-format`  | N     | JSON indentation used with `--parse`                                             |
| `--convert`       | N     | Converts the input to the format of the target model and writes it as output     |
| `--list-models`   | N     | Lists all known models as JSON                                                   |

#### Output

| Argument           | Multi | Description                                                                     |
|--------------------|-------|---------------------------------------------------------------------------------|
| `--out`            | N     | Path to write output to. `.` writes to the source path                          |
| `--buffer-output`  | N     | Buffers output for later use                                                    |
| `--prefix-output`  | N     | Prefixes each output line to indicate what it relates to                        |
| `--print-state`    | N     | Prints the shared variable state                                                |
| `--print-flat`     | N     | Prints the flattened messages                                                   |
| `--print-messages` | N     | Prints the messages                                                             |
| `--json-format`    | N     | JSON indentation for JSON output. Defaults to 4                                 |

#### Configuration and variables

| Argument          | Multi | Description                                                                      |
|-------------------|-------|----------------------------------------------------------------------------------|
| `--config`        | N     | Path to a ConvoCliConfig file. Defaults to `~/.config/convo/convo.json`          |
| `--inline-config` | N     | Inline configuration as JSON                                                     |
| `--env`           | Y     | Path to an env file to load environment variables from                           |
| `--var`           | Y     | Adds a variable. See below                                                       |
| `--vars`          | Y     | A JSON object of variables                                                       |
| `--vars-path`     | Y     | Path to a JSON or `.env` file of variables                                       |
| `--u-vars`        | Y     | A JSON object of unregistered variables. Use for sensitive or environment specific values that shouldn't be written to the conversation |

`--var` values are strings by default. Add a type after the name with a colon, and use dots to set
nested values. Vars without a value are set to `true`. Variables are assigned in the order
`--vars-path`, `--vars`, `--var`.

```sh
--var winner=Ricky_Bobby
--var 'second=Cal Naughton, Jr.'
--var age:number=38
--var userData.lastSignIn=2025-11-13
--var 'data:object={"accountId":"3PRF1vx4niGfQJ9qbMhm","userType":"admin"}'
--var isWinner
```

#### Project

| Argument          | Multi | Description                                                                      |
|-------------------|-------|----------------------------------------------------------------------------------|
| `--project-root`  | N     | Path to the project root used for `@/` paths. Defaults to `--exe-cwd` or the working directory |

#### Make

| Argument          | Multi | Description                                                                      |
|-------------------|-------|----------------------------------------------------------------------------------|
| `--make`          | N     | Builds make targets                                                              |
| `--make-targets`  | N     | Prints make targets as JSON                                                      |

#### API server

| Argument                | Multi | Description                                                                |
|-------------------------|-------|----------------------------------------------------------------------------|
| `--api`                 | N     | Runs an HTTP API server                                                    |
| `--api-port`            | N     | Port of the API server. Defaults to 7222                                   |
| `--api-reuse-port`      | N     | Allows the port to be reused for load balancing. Bun only                  |
| `--api-cors`            | N     | Enables CORS                                                               |
| `--api-cors-origins`    | Y     | Allowed CORS origins                                                       |
| `--api-logging`         | N     | Enables request logging                                                    |
| `--api-route-base`      | N     | Route the API is rooted at. Defaults to `/api/convo-lang`                  |
| `--api-static-root`     | N     | Folder of static files to serve                                            |
| `--api-db-root`         | N     | Convo-Db path to serve as the HTTP root, starting with the database name   |
| `--api-require-sign-in` | N     | Requires a JWT for all API endpoints                                       |
| `--api-module`          | Y     | Hono route modules to register, formatted as `routesCallback:moduleName`   |

#### Convo-Db

| Argument                         | Multi | Description                                                       |
|----------------------------------|-------|-------------------------------------------------------------------|
| `--db-map`                       | Y     | Maps a database name to a store, such as `dev:mem`, `prd:sqlite:./prd.db` or `default:layered`. Defaults to `default:sqlite` |
| `--db-map-layer`                 | Y     | Maps a layer of a layered database, such as `default:/app:fs:./src/app` |
| `--db-factory`                   | Y     | Connection string handlers, formatted as `importPackageName:factoryFunctionName` |
| `--load-db-function`             | Y     | Loads function files into a database, formatted as `db:/node/path:file/path`. Wildcards are supported |
| `--load-db-function-drop-export` | N     | Drops the ending export of bundled functions                      |
| `--db-function-bundle-command`   | N     | Command used to bundle functions. Defaults to `bun build "$dbFunctionSrcFilePath"` |
| `--load-db-blob`                 | Y     | Loads a file into a blob, formatted as `db:path-on-disk:path-in-db` |
| `--delete-db-blob`               | Y     | Deletes a blob, formatted as `db:path-in-db`                      |
| `--call-db-function`             | N     | Path of a database function to call                               |
| `--call-db-function-args`        | N     | Args passed to the called function as JSON                        |
| `--query-db`                     | N     | Runs a node query                                                 |
| `--execute-db-commands`          | N     | Executes database commands                                        |
| `--disable-api-db-auth`          | N     | Disables authentication for database API calls                    |

#### Other

| Argument                   | Multi | Description                                                             |
|----------------------------|-------|-------------------------------------------------------------------------|
| `--help`                   | N     | Prints help                                                             |
| `--echo-args`              | N     | Prints the arguments passed to the CLI                                  |
| `--generate-embedding`     | N     | Generates an embedding for the given text                               |
| `--embedding-model`        | N     | Model used to generate embeddings                                       |
| `--embedding-provider`     | N     | Provider used to generate embeddings                                    |
| `--embedding-format`       | N     | Format embeddings are returned in                                       |
| `--embedding-dimensions`   | N     | Number of embedding dimensions                                          |
| `--worker`                 | Y     | Path to a convo worker file                                             |
| `--watch-workers`          | N     | Watches worker files                                                    |
| `--worker-base-path`       | N     | Base path of workers                                                    |
| `--dry-run`                | N     | Runs workers without side effects                                       |
| `--disable-thread-logging` | N     | Disables worker thread logging                                          |
| `--sync-ts-config`         | Y     | Path to a tsconfig of a TypeScript project to synchronize               |
| `--sync-watch`             | N     | Updates synchronized TypeScript projects in real time                   |
| `--sync-out`               | N     | Directory for generated sync output files                               |
| `--spawn`                  | N     | Command to run in parallel with actions such as sync watching           |
| `--spawn-dir`              | N     | Directory the spawn command runs in                                     |
| `--create-next-app`        | N     | Creates a new Next.js app using the Convo-Lang template                 |
| `--create-app-dir`         | N     | Directory where apps are created                                        |
| `--create-app-working-dir` | N     | Directory where the create app command runs                             |


## CLI configuration
To allow the Convo-Lang CLI to access model providers, create a JSON file at
`~/.config/convo/convo.json`. Replace the values with your actual credentials.

```json
{
    "env": {
        "openAiApiKey": "{API key for using OpenAI models}",
        "openRouterApiKey": "{API key for using OpenRouter models}",
        "awsBedrockApiKey": "{API key for using AWS Bedrock models}",
        "firecrawlApiKey": "{API key used by std://web-search.convo}"
    },
    "defaultModel": "{Default LLM model to use - gpt-5, gpt-4.1, claude, llama, deepseek, etc}"
}
```

Environment variables, such as `OPENAI_API_KEY` and `FIRECRAWL_API_KEY`, are also used.


## API Server

`convo --api` runs an HTTP server that exposes the Convo-Lang runtime, so browser and client
applications can complete conversations without holding API keys.

```sh
convo --api --api-port 7222 --api-cors --api-cors-origins http://localhost:3000
```

The API is rooted at `/api/convo-lang` and includes endpoints such as:

| Endpoint                         | Description                                            |
|----------------------------------|--------------------------------------------------------|
| `POST /completion`               | Completes a flattened conversation                     |
| `POST /completion/stream`        | Completes a flattened conversation using SSE streaming |
| `GET /completion/support/{model}`| Returns the features supported by a model              |
| `GET /models`                    | Lists registered models                                |
| `POST /convert`                  | Converts a conversation to the format of its model     |
| `POST /rag/search`               | Runs a RAG search                                      |
| `POST /transcribe`               | Transcribes audio                                      |
| `POST /tts`                      | Converts text to speech                                |
| `POST /embeddings`               | Generates embeddings                                   |
| `/db/{dbName}`                   | Convo-Db commands, streams and blobs                   |

Clients connect with `HttpConvoCompletionService` or by setting the `__convoEndpoint` variable in a
conversation. Use `--api-require-sign-in` to require a JWT, `--api-static-root` to serve static
files and `--api-module` to add your own Hono routes.

In the browser, `initConvo` registers the `http-relay` provider, which sends completions to
`/api/convo-lang` by default. Use `convoApiBaseUrl` to set a full URL when the API is hosted on a
different domain than the frontend:

```js
initConvo({convoApiBaseUrl:'https://api.example.com/api/convo-lang'});
```


## Quick Start with NextJS
You can use `npx @convo-lang/convo-lang-cli --create-next-app` to quickly start building AI agents powered by Convo-Lang in a NextJS project.

**Step 1:** Create a project using the Convo CLI
```sh
npx @convo-lang/convo-lang-cli --create-next-app
```

**Step 2:** Open the newly created project in VSCode or your favorite editor
```sh
# Open project directory
cd {NEWLY_CREATED_PROJECT_NAME}

# Open Code Editor
code .
# -or-
vim .
# -or-
# Use GUI
```

**Step 3:** Copy the example env file to `.env.development`
```sh
cp example.env.development .env.development
```

**Step 4:** Add your OpenAI API key to `.env.development`
```conf
OPENAI_API_KEY={YOUR_OPEN_AI_API_KEY}
```

**Step 5:** Start the NextJS server
```sh
npm run dev
```

**Step 6:** Start modifying example agent prompts in any of the example pages
- `pages/index.tsx`: Routing agent that opens the requested agent
- `pages/agent/todo-list.tsx`: Todo list agent that can manage a todo list
- `pages/agent/video-dude.tsx`: Video player agent that plays the best YouTube videos
- `pages/agent/weather.tsx`: Weather agent that can tell you the weather anywhere in the world


## Ecosystem
Convo-Lang is the core language and runtime of a broader ecosystem.

### Convo-Lang Core
Provides the source format, parser, type system, runtime, flattening pipeline, function execution,
trigger handling, graph orchestration, imports, transforms, and provider integration.

### Convo-CLI
Runs Convo-Lang from the command line and supports local scripting, automation, app scaffolding,
model inspection, parsing, conversion, execution workflows and an API server.

### Convo-VSCode
Provides syntax highlighting, language tooling, in-editor execution, code block review,
and workflows for running and developing `.convo` and Convo-Make files directly in VSCode.

### Convo-REST
A Hono-based REST API for executing Convo-Lang from browser and client applications.

### Convo-View
A ReactJS chat UI built around Convo-Lang with support for streaming, file attachments, voice input,
live interaction, debugging tools, and extensive customization.

### Convo-Make
An LLM-powered scaffolding and generation system inspired by `make`, built on top of Convo-Lang.

### Convo-Db
A hybrid document, graph, and RAG-oriented database designed to work naturally with Convo-Lang.


## VSCode extension
The VSCode extension is the main way to use the Human Harness. Install it by searching for
`convo-lang` in the VSCode extensions tab.

https://marketplace.visualstudio.com/items?itemName=iyio.convo-lang-tools

![convo](https://raw.githubusercontent.com/convo-lang/convo-lang/refs/heads/main/assets/vscode-settings.png)

With the extension you can:

- Author and run `.convo` files with syntax highlighting, autocomplete and clickable imports
- Build reusable prompt templates and extend them into dated, task-specific conversations
- Answer an assistant's numbered questions in a split view
- Review, diff and apply file blocks, file operations and scripts
- Paste, preview and save images
- Estimate tokens for a conversation and each of its imports
- Run embedded Convo snippets from JavaScript, TypeScript, Python and Markdown
- Build and manage Convo-Make targets

See the [extension README](./packages/convo-lang-tools/README.md) for the full guide.


## Learn More

- Live tutorial and demos - [https://learn.convo-lang.ai](https://learn.convo-lang.ai)
- Core developer documentation - [./docs/convo-lang.md](./docs/convo-lang.md)
- VSCode extension - [./packages/convo-lang-tools/README.md](./packages/convo-lang-tools/README.md)

## IYIO ( eye·o )
Convo-Lang uses many packages from the IYIO library and originally began as a package inside that library.
IYIO is a collection of utilities and frameworks useful across many domains.

IYIO - https://github.com/iyioio/common

## Contact

Email - doc@convo-lang.ai

Join our sub Reddit - https://www.reddit.com/r/ConvoLang/

Join our Discord Server - https://discord.gg/GyXp8Dsa

X - https://x.com/ConvoLang

## Change Log

### v0.8.12
- **Convo-Make**: Added support for filtering items out of a make input list

### v0.8.11
- **Bug Fixes**: Fixed condition expression in graph ctrl
- **Functions**: Added a fallback for arrays returned as an object

### v0.8.10
- **Functions**: Added mdImg function for reading files and markdown images
- **Context**: Added ctx.getFullPath for getting full paths
- **Markdown**: Updated markdown image regex

### v0.8.4
- **Convo-Make**: Added better logging system - writes logs to a log file
- **Convo-Make**: Make stages now track which files they generate
- **Convo-Make**: Changed log directory name
- **Convo-Make**: Now ignores git-ignored convo-make files

### v0.8.3
- **Convo-Make**: Added support for targets to run shell commands instead of using AI
- **Convo-Make**: Now tracks stats in the `.convo-make/.convo-make-stats` folder
- **Convo-Make**: Target convo files can now be added to for regenerating outputs

### v0.8.2
- **VSCode Extension**: Added support for syncing an entire make file with one click
- **VSCode Extension**: Added support for forcing review when rebuilding individual targets
- **VSCode Extension**: Fixed list syncing and main make command
- **VSCode Extension**: Running make items are now auto-expanded
- **VSCode Extension**: Added support for selecting markdown sections and JSON properties of input context files
- **VSCode Extension**: Added support for syncing cache files with the current version of output
- **Convo-Make**: Review paths can now use wildcards
- **Convo-Make**: Added protocol property to `ConvoMakeApp` interface
- **Convo-Make**: Updated default system prompt to include instructions for full-content responses
- **Convo-Make**: Changed default markup color
- **Bug Fixes**: Fixed double-escaping var insertion
- **Build System**: Updated pkij configuration and publish scripts

### v0.8.1
- **Build System**: Installed pkij

### v0.8.0
- **Build System**: Replaced NX build system with pkij
- **Compatibility**: Removed CJS build format
- **Node Version**: Removed support for NodeJS v18. v20 and above are supported.
- **Package Management**: Changed package type to module for all `package.json` files
- **Infrastructure**: Ejected iyio and removed all NX dependencies

### v0.7.50
- **Convo-Make**: Added comprehensive Convo-Make system for build automation and code generation
  - Added support for make targets with dynamic inputs and outputs
  - Added multi-pass generation system with stage-based builds
  - Added sandbox mode for secure script execution
  - Added token usage tracking and observability improvements
  - Added VS Code build side panel integration
  - Added support for previewing components and generating images
  - Added recursive input searching and working directory improvements

### v0.7.49
- **Image Support**: Added support for image message responses in OpenAI API providers
- **Message Handling**: Enhanced message processing with custom handlers and role-specific append functions
- **Standard Library**: Added filesystem base64 functions and `std://` protocol imports
- **VS Code Extension**: Added buttons for make file operations, process indicators, and parsed target viewing
- **Legacy Code**: Moved legacy ConvoGraph code to a separate package and removed the deprecated VFS package

### v0.7.48
- **Bug Fixes**: Fixed inline prompting bugs
- **JSON Mode**: JSON response request messages are now only appended if the message is the last message in the conversation

### v0.7.46
- **OpenRouter Integration**: Added support for the OpenRouter API as a model provider

### v0.7.45
- **VSCode Extension**: Added settings menu to the VSCode extension
- **VSCode Extension**: Added configuration settings
- **VSCode Extension**: Added buttons for executing common actions
- **VSCode Extension**: Imports are now linkable
- **Error Handling**: `fRead` functions now catch errors for improved stability
- **AWS Bedrock**: Added support for using Bedrock API keys
- **Model Parameters**: Added model parameters that can be defined using tags or system variables
  - frequencyPenalty
  - presencePenalty
  - logprobs
  - reasoningEffort
  - seed
  - serviceTier
  - topLogprobs
  - responseVerbosity
  - logitBias
  - modelParams

### v0.7.43
- **OpenAI Models**: Added OpenAI model definitions for gpt-5 and gpt-oss
- **Package Deprecation**: Marked all exports from `@convo-lang/convo-lang-openai` as deprecated - all OpenAI support has been moved into the core package
- **Markdown & JSON Imports**: Markdown and JSON files can now be imported directly and use import templates
- **Virtual File System**: Added `ConvoVfsImportService` to handle imports using the virtual file system
- **HTTP Imports**: Added `ConvoHttpImportService` to handle imports over HTTP
- **CLI Improvements**: Replaced the custom ConvoCli import handler with the `ConvoHttpImportService` and `ConvoVfsImportService` services
- **VSCode Extension**: Fixed issues with converting and flattening relative imports

### v0.7.39
- **Bug Fix**: Replaced all uses of `instanceof` on Zod objects to fix issues caused by using different versions of Zod in the same project
- **Async Functions**: Added `convertAsync` and `flattenAsync` functions to the convo text template

### v0.7.38
- **Bug Fix**: Fixed a bug in the convo text template function that caused extern functions to not be registered
- **OpenAI**: Moved the `initOpenAiBackend` function into the main Convo-Lang package

### v0.7.37
- **Template Function Registration**: String template functions now register passed functions as extern functions, enabling JavaScript/TypeScript function calls within templates

### v0.7.36
- **Template Literals**: Added `convo`, `useConvo`, `useConvoValue` functions for using Convo-Lang as awaitable string template literals
- **Parser Enhancement**: Code passed to the Convo parser without defined roles now automatically uses the user role
- **UI Events**: Added `onInput` prop to `ConversationInput` for hooking into user typing
- **Completion Events**: Added `onCompletionStart` event with completion promise reference

### v0.7.34
- **JSON Tags**: The `@json` tag now supports inline anonymous types
- **RAG Behavior**: Updated the behavior of RAG messages to be more transparent
- **Edge Messages**: Function result responses do not affect edge messages until the function call is complete
- **Function Results**: Function result setters now include the path of updated object values instead of reassigning the entire object
- **VFS Functions**: Added functions for interacting with the virtual file system
- **Time Conversion**: Added functions for converting values to milliseconds
- **Function Registration**: Newly imported functions are now properly registered with the current execution context. This mainly affects imports

### v0.7.33
- **Child Conversations**: Child conversations now pass tasks up to their parents for better task coordination
- **Message Conversion**: Fixed convert message relaying functionality
- **RAG Integration**: RAG now adds tasks to the UI for better user visibility
- **API Routes**: Added mock API route for Convo demos
- **Bedrock Models**: Added user-friendly aliases to Bedrock models
- **UI Enhancements**: Added more styling options for suggestions and markdown viewer improvements
- **RAG Service**: Added `convoRagService` scope service to standardize RAG implementations
- **Pinecone Integration**: Added `@convo-lang/convo-lang-pinecone` package for using Pinecone as a RAG service
- **Extension**: Added Convo-Lang new file detection to the VS Code extension
- **Bug Fix**: Fixed a bug in the extension that caused new unsaved files to not be able to be completed

### v0.7.32
- **Model Listing**: Added support for listing all registered models
  - CLI: use the `--list-models` argument
  - Extension: Run the `List Convo Models` command
  - Conversation UI: enter the `/models` command
- **Prompt Conversion**: Added support for converting Convo into target LLM format
  - CLI: use the `--convert` argument
  - Extension: Run the `Convert Convo` command
  - Conversation UI: enter the `/convert` command
- **AWS CDK**: Added the `@convo-lang/convo-lang-aws-cdk` package for deploying Convo-Lang compatible APIs using AWS CDK
- **API**: Added the `/usage` endpoint to the standard Convo-Lang API routes
- **Models**: Added gpt-4.1 to the OpenAI model list and set it as default
- **System Variables**: Added the `__convoEndpoint` system variable for defining endpoints to Convo-Lang compatible endpoints using the HTTP relay service
- **Imports**: Added support for imports in the CLI and VS Code extension (filesystem and HTTP imports)
- **Extensions**: Added the `complete in new file` command to the VS Code extension
- **Convo Functions**: Added `aryContact`, `aryDistinct`, and `aryJoin` Convo functions for array operations
- **Error Handling**: The `Conversation` class now logs all parsing errors

### v0.7.31
- **Inline Prompts**: Added task display while executing inline prompts
- **UI**: Improved task view visuals for better user experience
- **Inline Prompts**: General improvements to inline prompting functionality

### v0.7.30
- **Bug Fix**: Restored empty tag values back to `undefined`

### v0.7.29
- **Inline Prompts**: Added `continue` inline prompt modifier for continuing conversations
- **Inline Prompts**: Added short symbols for extend and continue inline prompts
- **Inline Prompts**: Enhanced message inclusion rules - inline prompts now only include user and assistant messages by default
- **Inline Prompts**: Added `json:{Type}` modifier support for adding `@json` tags to inline prompts
- **Inline Prompts**: Auto-assign prompt role when no role is defined for inline prompts
- **Events**: Added `@on` tag for defining events, replacing `onUser` and `onAssistant` tags
- **Conditions**: Enhanced `condition` and `disabled` tags to support dynamic expressions

### v0.7.28
- **Message Triggers**: Added `onUser` and `onAssistant` message triggers for automatic function execution
- **Performance**: Added cached parsing for Convo-Lang code with `parseConvoType` and `parseConvoCached` functions
- **Content Merging**: Enhanced message merging with `prefix`, `suffix`, `append`, `prepend`, `replace`, and `replaceForModel` roles
- **Type System**: Added `TrueFalse` built-in type alias for boolean prompts

### v0.7.27
- **Inline Prompts**: Added support for inline prompts in functions using the
- **Features**: Added `serviceId` to `ConvoCompletionService` for better service identification
- **Performance**: Added model info caching to improve completion performance
- **API**: The HTTP completion service can now relay messages to its host
- **Infrastructure**: Upgraded iyio packages

### v0.7.26
- **Core**: Dropped support for old ai-complete packages
- **UI**: Added conversation input auto focus for better user experience
- **Bug Fixes**: Ignore edge messages if they don't have dynamic expressions

### v0.7.25
- **Models**: Added support for setting the default model using scope parameters
- **Bug Fix**: Made required role message hidden for better UX

### v0.7.24
- **Models**: Updated default model selection logic
- **API**: Added `requiredFirstMessageRole` to model info to account for models that must start conversations with a specific role
- **Infrastructure**: Updated convo-lang-api-routes to use the updated logic for selecting models

### v0.7.23
- **Infrastructure**: iyio package upgrades and source config improvements
- **Models**: Added support for Bedrock models
- **Processing**: Added pre and post processing for flat conversations for implementing model-specific capabilities

### v0.7.22
- **Components**: Component transformer optimizations
- **CLI**: CLI conversion improvements

### v0.7.21
- **Components**: Fixed the name of the description tag

### v0.7.20
- **UI**: Added markdown support in `MessageView`
- **Code Quality**: Made the generated component registry a const object for better type support

### v0.7.19
- **CLI**: Only allow TypeScript files to trigger scanning for better performance

### v0.7.18
- **UI**: Added `onVarsChange` to `ConversationView` for better state management

### v0.7.17
- **CLI**: Added `--create-next-app` command to the CLI for easier project setup
- **Components**: Better component support using type sync CLI

### v0.7.16
- **Security**: Removed free Tomorrow IO API key
- **CLI**: Added spawn support to the Convo CLI

### v0.7.15
- **Forms**: Added forms and multiple model support
- **Transformers**: Added transformer prompts
- **UI**: Added more UI display modes and component rendering support
- **API**: Added support for completion interception in API

### v0.7.13
- **Models**: Moved OpenAI service into the Convo-Lang package
- **Providers**: Started Anthropic provider development
- **Functions**: `executeFunctionResultAsync` now works with extern functions

### v0.7.11
- **Error Handling**: Catch errors while parsing conversation UI templates
- **Types**: Added convo-knowledge types

### v0.7.9
- **UI**: Added the hidden tag for message control
- **Rendering**: `ConversationView` rendering improvements

### v0.7.8
- **Transcription**: Added WhisperX transcription support
- **Graph**: Added more options for resuming convo graph traversers
- **Data**: Output user data in graph logs

### v0.7.6
- **Components**: Started agents development
- **Graph**: Added convo graph user data view
- **PDF**: Changed default art style of pdf-adventure

### v0.7.5
- **Components**: Made Gen compatible with React strict mode
- **Chat**: Started `ChatNodeView` development
- **VFS**: Added `createConvoVfsGenRenderer` for Gen components

### v0.7.4
- **Functions**: Functions that return `undefined` now work properly
- **Graph**: Added convo graph styling and pan zoom controls
- **Components**: Added Gen component status indicators
- **Documentation**: Added utility functions for message type checking

### v0.7.0
- **Parallel Processing**: Added support for parallel message execution
- **Caching**: Added message caching support in conversations
- **VFS**: Added VFS cache support
- **PDF**: Added convo-lang-pdf for reading PDFs
- **Components**: Added Gen component for generating data on the fly
- **Images**: Added image generation endpoint and `GenImg` component

### v0.6.9
- **UI**: Added `appendTrigger` and `getCtrl` to `ConversationView`
- **Dependencies**: Updated dependency versions

### v0.6.7
- **Examples**: Added NextJS example with animations
- **Functions**: Added `externFunctions` and `externScopeFunctions` to `ConversationOptions`
- **Vision**: Disabled vision for system messages in OpenAI converter

### v0.6.6
- **Examples**: Added NextJS example project
- **Documentation**: Updated READMEs and package.json repo URLs
- **Backend**: Added shorthand backend initialization for OpenAI

### v0.6.4
- **Tutorial**: Added Convo-Lang tutorial
- **Vision**: Added vision capability support for vision models
- **API**: Added message normalization
- **Services**: Replaced `AiCompletionService` with `@convo-lang/convo-lang-openai`

### v0.5.9
- **Examples**: Initialized NextJS example
- **Dependencies**: NPM audit fixes and resolved React double loading
- **Documentation**: Updated various documentation files

### Early Versions (v0.1.0 - v0.5.5)
- **Language Features**:
  - Basic Convo-Lang syntax and parsing
  - Message types (system, assistant, user)
  - Function definitions and extern functions
  - Variable assignment and dynamic expressions
  - Tags and comments system
  - Conditional messages and edge messages
  - Data structures (structs, enums, arrays)
- **Graph System**:
  - Convo graph workflow system
  - Node and edge traversal
  - Visual graph editor
- **Components**:
  - Component message handling
  - Markdown viewer
  - Conversation view and controls
- **Models**:
  - OpenAI integration
  - Model selection and configuration
- **Tools**:
  - VSCode extension
  - CLI tools
  - Python integration packages
- **Features**:
  - RAG (Retrieval Augmented Generation) support
  - Vision capabilities
  - JSON mode
  - Import system
  - Caching
  - Stats tracking
