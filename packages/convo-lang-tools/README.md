# Convo-Lang for VSCode - The Human Harness
Let AI do the work. Stay in control of how it gets done.

> Convo-Lang is the manual transmission of the AI world. You are in full control.

![convo](https://raw.githubusercontent.com/convo-lang/convo-lang/refs/heads/main/assets/vscode-demo.gif)

**Learn Convo-Lang with Live Demos** - [https://learn.convo-lang.ai](https://learn.convo-lang.ai)

**GitHub** - [https://github.com/convo-lang/convo-lang](https://github.com/convo-lang/convo-lang)

**VSCode Marketplace** - [https://marketplace.visualstudio.com/items?itemName=iyio.convo-lang-tools](https://marketplace.visualstudio.com/items?itemName=iyio.convo-lang-tools)

**NPM** - [https://www.npmjs.com/package/@convo-lang/convo-lang-tools](https://www.npmjs.com/package/@convo-lang/convo-lang-tools)

## Index
- [Why an Editor Instead of a Prompt Box or TUI](#why-an-editor-instead-of-a-prompt-box-or-tui)
- [What is Convo-Lang for VSCode?](#what-is-convo-lang-for-vscode)
- [Install](#install)
- [Settings](#settings)
- [Quick Start](#quick-start)
- [Prompts as Source Files](#prompts-as-source-files)
- [Project Root and Import Aliases](#project-root-and-import-aliases)
- [Controlling Context with Imports](#controlling-context-with-imports)
- [A Session with the Human Harness](#a-session-with-the-human-harness)
- [Everything Runs From the Source File](#everything-runs-from-the-source-file)
- [Example Workflows](#example-workflows)
- [File Blocks and Bash Blocks](#file-blocks-and-bash-blocks)
- [Overriding Std Imports](#overriding-std-imports)
- [Web Search](#web-search)
- [Post Response Requests](#post-response-requests)
- [Reasoning and Truncated Responses](#reasoning-and-truncated-responses)
- [Working with Output Blocks](#working-with-output-blocks)
- [Commands](#commands)
- [Editor Features](#editor-features)
- [Desktop Notifications](#desktop-notifications)
- [Convo-Make in VSCode](#convo-make-in-vscode)
- [Model Support](#model-support)
- [About Convo-Lang](#about-convo-lang)
- [Contact](#contact)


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


## What is Convo-Lang for VSCode?

Convo-Lang for VSCode is the VSCode extension for writing, running and managing Convo-Lang
conversations directly inside the editor.

Conversations live in plain `.convo` files. Each completion is appended to the file, so prompts,
responses, generated files and script output stay readable, diffable and committed to source
control.

Nothing is written to your project or executed without your say. Generated files are reviewed and
diffed before they are written. Scripts ask for confirmation before they run.

With the extension you can:

- Author and run `.convo` files with syntax highlighting, autocomplete and clickable imports
- Build reusable prompt templates and extend them into dated, task-specific conversations
- Answer an assistant's numbered questions in a split view
- Review, diff and write `FILE_CONTENT` blocks generated by the model
- Rename, delete and change the mode of files with `FILE_OP` blocks
- Run `RUNNABLE_SCRIPT` blocks and feed their output back into the conversation
- Inspect flattened conversations, variables, messages and provider-native requests
- Run embedded Convo snippets from JavaScript, TypeScript, Python and Markdown
- Take screenshots of all screens, a specific screen or an area of the screen and add them to a
  conversation (macOS)
- Build and manage Convo-Make targets


## Install

Install the extension from the VSCode Marketplace:

https://marketplace.visualstudio.com/items?itemName=iyio.convo-lang-tools

After installing, open the extension settings and configure an API key for OpenAI, OpenRouter, AWS
Bedrock or any OpenAI compatible provider. You can open the settings by clicking the tools (🛠️)
icon in the top right of any `.convo` file, or by running `Convo: Open Settings`.

![convo](https://raw.githubusercontent.com/convo-lang/convo-lang/refs/heads/main/assets/vscode-settings.png)


## Settings

| Setting                        | Default                    | Description                                                                                |
|--------------------------------|----------------------------|--------------------------------------------------------------------------------------------|
| `convo.defaultModel`           | `gpt-4.1`                  | Default AI model to use for completions                                                    |
| `convo.openAiBaseUrl`          | `https://api.openai.com`   | API base URL of an OpenAI compatible API                                                   |
| `convo.openAiApiKey`           |                            | OpenAI, or OpenAI compatible, API key                                                      |
| `convo.openRouterBaseUrl`      | `https://openrouter.ai/api`| API base URL of OpenRouter                                                                 |
| `convo.openRouterApiKey`       |                            | OpenRouter API key                                                                         |
| `convo.firecrawlApiKey`        |                            | Firecrawl API key used by the web search tool (`std://web-search.convo`)                   |
| `convo.awsBedrockProfile`      |                            | AWS profile name used for Bedrock                                                          |
| `convo.awsBedrockApiKey`       |                            | AWS Bedrock API key                                                                        |
| `convo.awsBedrockRegion`       | `us-east-1`                | AWS region used for Bedrock                                                                |
| `convo.notifyOnCompletion`     | `true`                     | Show a notification when a completion finishes for a document that is not the active editor |
| `convo.alwaysRunOutputScripts` | `false`                    | Run `RUNNABLE_SCRIPT` blocks without a confirmation prompt                                 |
| `convo.persistAppliedCodeBlocks` | `true`                   | Save the applied state of code blocks across reloads. When off, it is kept in memory only  |
| `convo.showMessageCodeLens`    | `true`                     | Show code lens buttons above the last message                                              |
| `convo.showImageCodeLens`      | `true`                     | Show preview and save code lens buttons above markdown images                              |
| `convo.foldReasoningMessages`  | `true`                     | Fold `> reasoning` messages when a file is opened and when a completion adds them          |
| `convo.maxAutoCompletions`     | `10`                       | Max number of completions added by auto continuing. `-1` disables the max                  |
| `convo.desktopNotifications`   | `false`                    | Send a native desktop notification when a completion finishes                              |
| `convo.desktopNotificationsWhen` | `unfocused`              | When to send desktop notifications: `unfocused`, `inactiveDocument` or `always`            |
| `convo.screenshotFormat`       | `jpg`                      | Image format of screenshots taken by `Convo: Take Screenshot`: `jpg` or `png`              |
| `convo.autoContinueTruncated`  | `false`                    | Automatically continue responses cut off by the max output tokens                          |
| `convo.ignoreGitIgnoredPaths`  | `true`                     | Ignore git ignored files and folders in path autocomplete                                  |

When a `convo.*` setting changes, other than `convo.notifyOnCompletion`,
`convo.persistAppliedCodeBlocks`, `convo.showMessageCodeLens`, `convo.showImageCodeLens`,
`convo.foldReasoningMessages`, `convo.desktopNotifications`, `convo.desktopNotificationsWhen`, `convo.screenshotFormat` and
`convo.ignoreGitIgnoredPaths`,
the extension asks you to reload the window so the change takes
effect.


## Quick Start

### 1. Create a `.convo` file

Create a file such as `hello.convo`, or run `Convo: New File` (`Shift+Alt+Ctrl+N` / `Shift+Alt+Cmd+N`).

```convo
> system
You are a concise engineering assistant.

> user
Summarize the tradeoffs between REST and GraphQL.
```

### 2. Run the conversation

Do any one of the following:

- Click the play button in the top right of the editor
- Run `Convo: Complete` from the Command Palette
- Press `Ctrl+R` (Windows/Linux) or `Cmd+R` (macOS)

### 3. Keep going

The assistant's response is appended to the file, followed by a new `> user` message. The file is
saved automatically. Type your next message and complete again.

Completions run in the background, so you can switch to other files while one is running. If the
document isn't in the active editor when the completion finishes, a notification appears with an
`Open` button.


## Prompts as Source Files

Because conversations are plain files, prompting becomes part of your project like any other
source file. A common approach is a `convo` folder at the project root.

- Shared behavior lives in base files.
- Area-specific context lives in template files that start with an underscore.
- Each task is its own dated conversation file that extends a template.

```text
- project root
    |
    + - (other project folders and files ...)
    |
    + - convo
        |
        + - base.convo: Defines common project wide behavior
        |
        + - coding-style.md: Markdown file describing the coding style of the project
        |
        + - frontend: Folder containing conversations specific to the frontend
        |   |
        |   + - _frontend.convo: Contains a system prompt and context files specific to the frontend
        |   |
        |   + - frontend-2026-11-06-0001-convert_to_tailwinds.convo
        |
        + - backend: Folder containing conversations specific to the backend
            |
            + - _backend.convo
```

`convo/base.convo`
```convo
@import std://file-blocks.convo
@import std://file-imports.convo
@import std://file-import-requests.convo
@import ./coding-style.md !tag:CODING_STYLE

> define
__model='open-router/anthropic/claude-opus-5.5'
enableReview=true

> system
You are a pragmatic coding assistant that prefers clean minimalist code. You are working in the
Acme web app repo.

@edge
@condition enableReview
> system
Before generating a response for the user always ask them any questions you may have to clarify and
when possible present them with multi-choice options. Do not respond with XML File Blocks before receiving
confirmation from the user. Avoid using unnecessary markdown formatting such as large amounts of bolding
in your questions, the user will be reading the questions as raw markdown.
```

The second system message is only included when `enableReview` is true, so every conversation
asks questions first by default. `@edge` evaluates the condition after the rest of the
conversation, so a task file can turn questions off for a small, obvious change:

```convo
@import ./_frontend.convo !template

> define
enableReview=false

> user
Fix the typo in the footer copyright notice
```

`convo/frontend/_frontend.convo`
```convo
@import ../base.convo
@import @/**/* !ls
@import @/src/index.html !file
@import @/src/**/*.ts !docs
@import @/docs/style-guide.md

> system
You are making changes to the frontend of the app. Keep the documentation comments of the files you
change up to date.
```

The template gives the model a list of every file in the repo, the full `index.html`, the
documentation comment of every TypeScript file and the style guide. See
[Controlling Context with Imports](#controlling-context-with-imports).

`convo/frontend/frontend-2026-11-06-0001-convert_to_tailwinds.convo`
```convo
@import ./_frontend.convo !template

> user
Convert the style system to Tailwinds V4
```

Why this works well:

- Every prompt, response and generated file is committed alongside the code it changed. You can
  see in `git log` why a change was made.
- Template files such as `_frontend.convo` keep context and rules in one place. Improving a
  template improves every future conversation that extends it.
- Context files such as `index.html` and `style-guide.md` are imported from the project, so the
  model always sees the current version.
- Dated file names sort naturally and never collide. Numbers increase automatically within a day.
- Teammates can open any conversation, read exactly what was asked, and continue or fork it.

### Larger projects

In a monorepo, keep convo folders close to the code they change. Shared templates live in the root
`convo` folder, and each app gets its own `convo` folder next to its source, along with a `context`
folder for design docs and notes the model should read.

```text
@/
|-- context
|   |-- api-backend.md
|   |-- coding-rules.md
|   +-- frontend-apps.md
|-- convo
|   |-- base.convo
|   |-- coding-style.md
|   |-- icons.convo
|   |-- generate-commit-message.convo
|   |-- api
|   |   |-- _api.convo
|   |   |-- api-2026-11-02-0001-workspace_invite.convo
|   |   +-- api-2026-11-18-0001-server_config.convo
|   +-- frontend
|       |-- _frontend.convo
|       +-- frontend-2026-11-18-0001-logging.convo
+-- apps
    |-- dashboard
    |   |-- components
    |   |-- context
    |   |   +-- dashboard.md
    |   |-- convo
    |   |   |-- _dashboard.convo
    |   |   |-- dashboard-2026-11-20-0001-workspaces_page.convo
    |   |   +-- dashboard-2026-11-24-0001-access_grant.convo
    |   |-- lib
    |   |-- pages
    |   +-- www
    |       +-- dashboard.html
    +-- marketing-site
        |-- convo
        |   |-- _marketing-site.convo
        |   |-- _animation.convo
        |   |-- animation-2026-11-29-0001-hero.convo
        |   +-- marketing-site-2026-11-28-0001-open_graph.convo
        |-- lib
        +-- www
            +-- marketing-site.html
```

Each app template extends the shared base and imports the context of its app:

`apps/dashboard/convo/_dashboard.convo`
```convo
@import @/convo/base.convo
@import @/convo/icons.convo
@import @/context/frontend-apps.md !file
@import @/apps/dashboard/context/dashboard.md !file
@import @/apps/dashboard/**/*.ts !docs
@import @/apps/dashboard/www/dashboard.html !file

> system
You are working on the dashboard app located at `@/apps/dashboard`.
```

An app can have more than one template. `_animation.convo` extends `_marketing-site.convo` and adds
the files needed for animation work, so animation tasks start with exactly that context.


## Project Root and Import Aliases

Paths starting with `@/` are relative to the project root. The project root is the workspace folder
that contains the convo file, or the first workspace folder. If a `convo-config.json` file is found
in the workspace folder or one of its parents, the folder containing the config file is used
instead.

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
- File blocks, file operations and script `cwd` attributes accept `@/` and `@(ALIAS_NAME)/` paths.
  `std://file-blocks.convo` and the script block imports instruct the model to use `@/` paths.
- Changes to `convo-config.json` are applied without reloading the window.


## Controlling Context with Imports

Imports are how you decide what the model sees. A `.convo` file is parsed and merged into the
conversation. Any other file is added as content in a system message. Imports are read every time
the conversation is completed, so the model always sees the current version of each file.

Import paths can be relative to the convo file, project root paths starting with `@/`, alias paths
such as `@(ui)/`, `https://` URLs or `std://` standard imports. Ctrl/Cmd+click a path to open it.

### Globs

```convo
@import @/src/**/*.ts !file
@import @/docs/*.md
```

- `*` matches within a directory and `**` matches any depth.
- Glob imports skip `node_modules`, `.git` and `venv` folders and files ignored by git.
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

#### `!template`

```convo
@import ./_frontend.convo !template
```

Marks the file as the template the conversation extends. The file is imported normally. When you
run `Convo: Extend Template` from a file that extends a template, the new file extends the same
template instead of the current conversation. See [Templates and Forking](#templates-and-forking).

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
[Post Response Requests](#post-response-requests).


## A Session with the Human Harness

This walkthrough adds a profile page to a small project using the templates from
[Prompts as Source Files](#prompts-as-source-files). The front end is plain HTML, CSS and TypeScript
with no framework.

### 1. Start from the template

Open `convo/frontend/_frontend.convo`, press `Ctrl+Shift+K` / `Cmd+Shift+K` and enter `profile_page`.
The extension creates `frontend-2026-11-27-0001-profile_page.convo`:

```convo
@import ./_frontend.convo !template

> user
```

The context is already in place: the base system prompt, the coding style, a list of every file in
the repo, the documentation of every TypeScript file and the full `index.html`.

### 2. Describe the task

```convo
> user
Implement the profile page. This is a private page only the signed in user can see. Let the user
set their profile picture, their name and an about section written in markdown. Use the markdown-it
package from a CDN to render the about section.
```

### 3. Answer the questions

Press `Ctrl+R` / `Cmd+R`. Because `enableReview` is on, the model answers with questions instead
of code:

```convo
> assistant
1. Where should the profile picture be stored?
   - a) Upload it with the existing file API
   - b) Store it as a data URL on the user record
2. How should the about section be edited?
   - a) A textarea with a preview toggle
   - b) Side by side editor and preview
3. Should raw HTML in the markdown be allowed?
   - a) No, disable HTML in markdown-it
   - b) Yes
```

Press `Ctrl+Shift+L` / `Cmd+Shift+L` (`Convo: Answer Questions Split`). The questions stay on the
left and numbered placeholders are added on the right. Fill in the answers and press `Ctrl+R`. If
none of the options fit, write what you want instead, and the model asks a follow-up if it needs
one.

### 4. The model gathers what it needs

With the answers, the model knows exactly what to build. It may need the full content of files the
template only listed or documented. Because `base.convo` imports `std://file-imports.convo`, it calls
`addFileImports`. The call is written to the conversation as a `startFileImport` and `endFileImport`
message pair, the files are added in full, and the completion continues. You can see exactly which
files it pulled in.

### 5. Review the changes

The response is a set of `FILE_CONTENT` blocks. Nothing has been written yet, and `git status` is
still clean. In this example the model returns:

- a find-replace block that documents the new page in `@/README.md`
- a find-replace block that adds helper functions to `@/src/lib/user-lib.ts`
- a full file block for the new `@/src/pages/profile-page.ts`

Find-replace blocks send only the text that changes, which keeps edits to large files cheap.

The blocks of the message are applied together as an editor transaction. The Transactions view
lists the transaction and its operations. Click `Review` on the transaction to step through a diff
of each file, accept or reject each block, then choose `Apply and Stage Accepted`. For a quick
look instead, use the `Open Diff` code lens on each block, then `Apply` on the transaction. See
[Editor transactions](#editor-transactions) and [Guided review](#guided-review).

### 6. Commit the code and the conversation

```text
modified:   README.md
modified:   src/lib/user-lib.ts
new file:   src/pages/profile-page.ts
new file:   convo/frontend/frontend-2026-11-27-0001-profile_page.convo
```

Commit them together. The conversation records the request, the questions, your answers, the files
the model read and the changes it proposed, right next to the code it produced.

### 7. Start the next task clean

For a small follow-up to the same change, add another `> user` message and complete again. For the
next feature, press `Ctrl+Shift+K` from inside this file. The new file extends `_frontend.convo`
directly, so the next task starts with a fresh context instead of carrying this whole conversation
along.


## Everything Runs From the Source File

The convo file is the whole interface. There is no separate chat panel. Actions appear as code
lenses right where they apply:

| Where                       | Code lenses                                                                       |
|-----------------------------|-----------------------------------------------------------------------------------|
| Above the last message      | `Complete`, `Convert`, `Flatten`, `Estimate Tokens`, `Answer Questions`           |
| Above each output block     | `Open Output`, `Open Diff`, `Copy Output`, `Run Script`, `Preview`                |
| Above each `@import` line   | Token estimate of the import, after running `Estimate Tokens`                     |
| Above each markdown image   | `Preview`, `Save`, `Save As` and the type and size of the image                   |

See [Message buttons](#message-buttons), [Code lenses](#code-lenses),
[Token estimates](#token-estimates) and [Image code lenses](#image-code-lenses).

### Images live in the conversation

Images in a convo file are markdown images, usually with data URLs. The screenshot you asked about
is stored in the same file as the question and is committed with it.

```convo
> user
The submit button overlaps the footer on mobile. Fix the layout.

![mobile signup screen](data:image/png;base64,iVBORw0KGgo...)
```

- Paste a screenshot or an image file into a convo file and it is inserted as a data URL with the
  alt text selected. Type a description and press `Tab` to move past the image.
- `Preview` opens the image beside the editor. `Save` writes it next to the convo file. `Save As`
  can replace the data URL with the relative path of the saved file to keep the convo file small.
- Images can also use local paths or URLs, and image files imported with `@import` are added as
  images.


## Example Workflows

### Templates with Answer Questions Split (recommended)

This workflow combines templates, clarifying questions and review-first file edits. It uses the
layout from [Prompts as Source Files](#prompts-as-source-files).

1. Open `convo/frontend/_frontend.convo`.
2. Press `Ctrl+Shift+K` / `Cmd+Shift+K` (`Convo: Extend Template Named`) and enter
   `convert_to_tailwinds`. The extension creates
   `frontend-2026-11-06-0001-convert_to_tailwinds.convo` containing
   `@import ./_frontend.convo !template` and an empty `> user` message.
3. Type the task, for example `Convert the style system to Tailwinds V4`, and press
   `Ctrl+R` / `Cmd+R`.
4. The system prompt in `base.convo` tells the model to ask questions first, so it responds with
   numbered, multi-choice questions:

    ```convo
    > assistant
    1. How should Tailwind be loaded?
       - a) CDN using @tailwindcss/browser
       - b) Tailwind CLI build step
    2. Should the existing CSS file be removed after conversion?
       - a) Yes
       - b) No, keep it for reference
    ```

5. Press `Ctrl+Shift+L` / `Cmd+Shift+L` (`Convo: Answer Questions Split`). The extension:
    - splits the editor
    - collapses the side bar
    - sizes the left editor to 2/3 of the window so the questions stay readable
    - moves the cursor in the left editor to the `> assistant` line and scrolls it to the top
    - enables word wrap
    - adds numbered placeholders to a new `> user` message in the right editor, with the cursor
      after `1. `

    ```convo
    > user
    1. a
    2. b
    ```

6. Fill in the answers and press `Ctrl+R` / `Cmd+R`.
7. The model responds with `FILE_CONTENT` blocks. Click `Review` on the transaction in the
   Transactions view to step through each change, accept or reject blocks and apply the accepted
   ones. You can also use the `Open Diff` code lens, then `Apply` on the transaction or
   `Apply All In File`. See [Guided review](#guided-review).
8. Commit the source changes along with the conversation file.

For the next task, press `Ctrl+Shift+K` again from inside the dated conversation. Because the
current file already extends `_frontend.convo` with `!template`, the new file extends
`_frontend.convo` directly, not the previous conversation. Each task starts with a clean context.

### Prompt iteration

1. Write a conversation in a `.convo` file and press `Ctrl+R` / `Cmd+R`.
2. Read the response, add to the new `> user` message and complete again.
3. To try a different direction without losing the current thread, run `Convo: Fork`. To fork and
   complete in one step, press `Ctrl+Shift+R` / `Cmd+Shift+R` (`Convo: Complete Fork`). The fork is
   saved next to the original as a dated file, such as `my-chat-2026-11-06-0001.convo`. If text is
   selected, only the selection is forked.
4. Use `Convo: Flatten` or `Convo: Vars` to check what is actually sent to the model.

### Script loop

1. Import bash blocks into your conversation:

    ```convo
    @import std://bash-blocks.convo

    > user
    Find all TODO comments in the src directory
    ```

2. Complete the conversation. The model responds with a `RUNNABLE_SCRIPT` block.
3. Click the `Run Script and complete` code lens above the block. After you confirm, the script
   runs and its output is streamed into a `SCRIPT_OUTPUT` block in a new user message. The
   conversation is then completed automatically, with the output in context.
4. Repeat until the task is done. Use `Run Script` instead if you want to read the output before
   completing.

### Embedded Convo in JS, TS, Python and Markdown

Convo-Lang embedded in other files is highlighted and can be run directly.

~~~ts
// Template literals tagged with a function starting with "convo"
const planets=await convo`
> user
List the planets in our solar system
`;

// Or a /*convo*/ comment before a template literal
const prompt=/*convo*/`
> user
Tell me a joke
`;
~~~

~~~python
prompt="""*convo*
> user
Tell me a joke
"""
~~~

~~~md
```convo
> user
Tell me a joke
```
~~~

To run an embedded snippet:

1. Select the Convo code.
2. Run `Convo: Complete` from the Command Palette. The selection opens in a new untitled `.convo`
   document and is completed there. The new document is not saved automatically.

`Convo: Parse` and `Convo: Convert` also work on selections in non-convo files.


## File Blocks and Bash Blocks

Convo-Lang includes standard imports that teach the model to respond with structured blocks the
extension understands. Ctrl/Cmd+click a `std://` import to view its contents as a read-only virtual
document.

### File blocks

```convo
@import std://file-blocks.convo
```

This instructs the model to return file changes as `FILE_CONTENT` XML blocks. Each block has a
`target-output-path` and a fenced code block. It can be a full file replacement or a find and
replace edit.

~~~xml
<FILE_CONTENT name="example.ts" target-output-path="./src/example.ts">
``` ts
export const value='hello';
```
</FILE_CONTENT>
~~~

Find and replace blocks use the `find-replace` attribute. The text before the separator is
replaced with the text after it.

~~~xml
<FILE_CONTENT name="example.ts" target-output-path="./src/example.ts" find-replace>
``` ts
export const value='hello';
//// replace-with ////
export const value='goodbye';
```
</FILE_CONTENT>
~~~

- `find-replace` can be a boolean, a number, or `all` to replace every match.
- `find-replace-separator` sets a custom separator.
- Blocks are applied in editor transactions. By default each message is one transaction. See
  [Editor transactions](#editor-transactions).
- Find-replace blocks in a transaction must not overlap. Content replaced by a find-replace block
  and content added by an append or prepend block is locked until the transaction is flushed.
- If any find text is not found, the whole transaction fails and nothing is written.

#### Append and prepend

The `append` and `prepend` attributes add the content of a block to the end or start of the
target file instead of replacing it.

~~~xml
<FILE_CONTENT name="example.ts" target-output-path="./src/example.ts" append>
``` ts
export const other='world';
```
</FILE_CONTENT>
~~~

- A newline is added between the existing content and the new content if one is missing.
- `no-newline` joins the content without adding a newline. The newline before the closing code
  fence is not included.
- If the target file doesn't exist, it is created.
- `append` and `prepend` are ignored when combined with `find-replace`.

Target paths are resolved relative to the `.convo` file. `@/` and `@(ALIAS_NAME)/` paths are
resolved from the project root.

### File operations

File blocks also teach the model to rename, delete and change the mode of files using self-closing
`FILE_OP` tags.

~~~xml
<FILE_OP op="rename" from="./src/old-name.ts" to="./src/new-name.ts"/>
<FILE_OP op="delete" path="./src/unused.ts"/>
<FILE_OP op="delete" path="./src/generated/**/*.js"/>
<FILE_OP op="setMode" path="./scripts/build.sh" mode="+x"/>
~~~

| Op        | Attributes     | Description                                                                                                  |
|-----------|----------------|--------------------------------------------------------------------------------------------------------------|
| `rename`  | `from`, `to`   | Renames or moves a file. Open editors follow the file. Parent directories are created as needed. Fails if the target exists. Globs are not supported. |
| `delete`  | `path`         | Moves the matched files or directory to the trash                                                            |
| `setMode` | `path`, `mode` | Sets the mode of the matched files. `mode` can be octal, such as `755`, or `+x`, `-x`, `+w`, `-w`, `+r`, `-r` applied to all users. Skipped with a warning on Windows. |

- Paths are resolved relative to the `.convo` file, or from the project root for `@/` and
  `@(ALIAS_NAME)/` paths. Paths outside the workspace folder are rejected.
- `delete` and `setMode` paths support globs. `*` matches within a directory and `**` matches any
  depth. `**.ts` is treated as `**/*.ts`. Glob matches respect `files.exclude`.
- File operations and file blocks are applied in the order they appear, as part of the editor
  transaction they belong to.
- `Preview` lists the files an operation matches. Operations can't be applied on their own.

### Editor transactions

File blocks and file operations are applied in editor transactions. All changes of a transaction
are applied together. If any operation fails, nothing in the transaction is written.

- By default each message is its own transaction.
- Find-replace blocks in a transaction can't overlap. A find only matches unlocked content.
  Replacements and appended or prepended content are locked until the transaction is flushed.
- A full file block replaces the content of the file but fails if the file contains locked
  content.
- A find that matches nothing fails the transaction. A find-replace with a count replaces up to
  that many matches.
- Files are only read when an operation needs their content. Renames and deletes don't read files.
- Operations are applied to disk in order. A changed file is written at the position of its last
  content operation.

The model can control transactions using self-closing tags:

| Tag                               | Description                                                                                          |
|-----------------------------------|------------------------------------------------------------------------------------------------------|
| `<START_EDITOR_TRANSACTION/>`     | Starts a transaction that stays open across messages until it is committed or aborted                |
| `<FLUSH_EDITOR_TRANSACTION/>`     | Applies the operations before it in memory and unlocks their content. Nothing is written to disk     |
| `<COMMIT_EDITOR_TRANSACTION/>`    | Ends the transaction. All of its changes are applied when it is applied                              |
| `<ABORT_EDITOR_TRANSACTION/>`     | Ends the transaction and discards its changes                                                        |

- `FLUSH`, `COMMIT` and `ABORT` without a started transaction apply to the transaction of the
  message. A nested `START` is ignored.
- A transaction that is never committed or aborted stays open and is not applied.
- A `RUNNABLE_SCRIPT` commits the transaction before it, so files are on disk before the script
  runs. Blocks after the script start a new transaction. A started transaction continues after the
  script and is closed by its `COMMIT` or `ABORT`.
- `std://file-blocks.convo` teaches the model these rules.

### Bash blocks

```convo
@import std://bash-blocks.convo
```

This instructs the model to return runnable scripts as `RUNNABLE_SCRIPT` blocks:

~~~xml
<RUNNABLE_SCRIPT script-name="list-project" cwd="." target-shell-type="bash">
``` bash
ls -la
```
</RUNNABLE_SCRIPT>
~~~

Supported `target-shell-type` values:

| Type     | Runs with                         |
|----------|-----------------------------------|
| `bash`   | `bash`                            |
| `node`   | `node --input-type=module` (ESM)  |
| `bun`    | `bun run -`                       |
| `python` | `python3 -`                       |

- The script is piped to the interpreter through stdin.
- `cwd` is resolved relative to the `.convo` file, or from the project root for `@/` and
  `@(ALIAS_NAME)/` paths.
- stdout and stderr are streamed into the conversation:

~~~xml
> user

<SCRIPT_OUTPUT script-name="list-project">
``` output
...
```
</SCRIPT_OUTPUT>
~~~

A progress notification shows the process ID and can be used to cancel the script. A non-zero
exit code, signal or cancellation is noted at the end of the output.

Before running a script, the extension asks for confirmation. Choosing `Always Run Script` sets
`convo.alwaysRunOutputScripts` to `true` and skips the prompt from then on.


## Overriding Std Imports

Standard imports, such as `std://file-blocks.convo`, can be customized per project by placing a file
with the same name in the `.convo/std` folder of the project root.

- `std://file-blocks.convo` is overridden by `@/.convo/std/file-blocks.convo`.
- An override replaces the convo source of the import. Functions, types, components and message
  wrappers of the built-in import are kept. For example, overriding `std://file-imports.convo`
  changes the instructions given to the model without removing the `addFileImports` function.
- A file that does not match a built-in import defines a new `std://` import.
- When no override file exists the built-in import is used.
- Overrides are read from disk each time an import is loaded. Save an override file before
  completing, unsaved changes are not used.
- The project root is determined as described in
  [Project Root and Import Aliases](#project-root-and-import-aliases).
- An override can not import the built-in version of itself. Start from a copy of the built-in
  import instead.
- Ctrl/Cmd+click on a `std://` import opens its override file when one exists.

### Convo: Override Std Import

Run `Convo: Override Std Import` to create an override. If the cursor is on an `@import std://...`
line that import is used, otherwise you pick from the list of built-in std imports. The convo
source of the built-in import is copied to `@/.convo/std/` and opened so it can be edited. If the
override already exists it is opened without being modified.


## Web Search

Import the web search tool to let the model search the web:

```convo
@import std://web-search.convo
```

Web search uses Firecrawl. Set `convo.firecrawlApiKey` to a Firecrawl API key. If no key is set,
calls to the tool return an error result that the model can see.

The model calls the `searchWeb` function. Each call is written to the conversation as a
`searchWeb` message, followed by one `searchResult` message per result:

```convo
@limit 3
> searchWeb
typescript allman brace formatter

@sourceLink https://example.com/a
> searchResult
Example Title

Snippet text...
```

- `limit` defaults to 5. `@limit` and `@offset` are only written when they are passed. Firecrawl
  ignores `offset`.
- `includeLinkTarget` adds the markdown of each result page in a `LINK_TARGET_CONTENT` tag. This is
  slower and uses more Firecrawl credits. The call message is tagged `@includeLinkTarget`.
- When there are no results, a single empty `searchResult` message tagged `@emptySearchResult` is
  written.
- Set `__disableWebSearchWrapper` to `true` to write normal call and result messages instead.
  `__disableMessageWrappers` disables all message wrappers, including file import wrappers.


## Post Response Requests

Post response requests let the model make requests at the end of its response. Requests are written
as self-closing tags inside a `POST_RESPONSE_REQUESTS` XML tag. They are usually included with other
response text, but a response can contain only requests.

```convo
@import std://post-response-requests.convo
```

This adds a system prompt describing the `POST_RESPONSE_REQUESTS` tag and sets the
`__enablePostResponseRequests` variable to `true`.

- Only requests in the last assistant message are handled. They are handled when the completion
  finishes.
- The last `POST_RESPONSE_REQUESTS` tag must end the response. Only whitespace is allowed after its
  closing tag. Otherwise all requests in the response are ignored.
- If the response contains more than one `POST_RESPONSE_REQUESTS` tag, all of them are handled.

### File import requests

```convo
@import std://file-import-requests.convo
```

This also imports `std://post-response-requests.convo`. The model can request files with
`IMPORT_FILE_REQUEST` tags. Each requested file is added as a `!file` import tag on the new
`> user` message, so it is in context the next time you complete.

```convo
> assistant
What features should the page include?

<POST_RESPONSE_REQUESTS>
<IMPORT_FILE_REQUEST path="@/pages/profile.tsx"/>
</POST_RESPONSE_REQUESTS>

@import @/pages/profile.tsx !file
> user
```

If `std://file-imports.convo` is also imported, the system prompt tells the model when to use each
one. It uses the `addFileImports` function when it needs files right away. It uses import file
requests when it needs files for its next response, for example in multi step tasks where it returns
a plan or questions for you to review first. Import order doesn't matter.

- Paths outside the project root are written as a commented out import, such as
  `// @import ../secret.txt !file - outside of project root`. Set `__allowImportRequestAboveRoot`
  to `true` to allow any path.
- Paths containing whitespace are written as a comment and not imported.
- You can edit or remove the import tags before completing again.


### Auto continue

```convo
@import std://auto-continue.convo
```

This also imports `std://post-response-requests.convo`. The model can request another response with
a `CONTINUE` request when its work doesn't fit in a single response. A user message tagged
`@autoContinue` is appended and the conversation is completed again, without waiting for you.

```convo
> assistant
Here are the first 10 files...

<POST_RESPONSE_REQUESTS>
<CONTINUE/>
</POST_RESPONSE_REQUESTS>

@autoContinue
> user
Please continue exactly where you left off
```

- The model is told to only use `CONTINUE` when it doesn't need feedback from you, and to ask all of
  its questions up front before starting work that spans multiple responses.
- File import requests in the same response are added as `!file` imports on the continue message.
- The number of completions added by auto continuing is limited by `convo.maxAutoCompletions` and
  the `__maxAutoCompletions` variable. The lowest value wins and `-1` disables the max. The default
  is 10.
- When the max is reached, the continue message is appended with a `@maxAutoCompletionsReached`
  tag instead and no new `> user` message is added. Complete the conversation to start the loop
  again.
- Canceling the completion stops auto continuing.


## Reasoning and Truncated Responses

### Reasoning

Reasoning is off by default. Two variables control it:

| Variable           | Description                                                                                         |
|--------------------|-----------------------------------------------------------------------------------------------------|
| `__trackReasoning` | Writes reasoning returned by the model to the conversation. Reasoning is not sent back to the model |
| `__sendReasoning`  | Writes reasoning to the conversation and sends it back to the model. Implies `__trackReasoning`, even when it is `false` |

```convo
> define
__sendReasoning=true
```

When reasoning is tracked, it is written to the conversation as a `> reasoning` message. The
message is placed before the response or function call it belongs to. Examples are Claude through
OpenRouter and models on AWS Bedrock.

```convo
@reasoningDetails {"format":"openai-reasoning-details","details":[...]}
> reasoning
The user wants a profile page. I should check the user lib first...

> assistant
1. Where should the profile picture be stored?
```

- The readable reasoning is the content of the message. `@reasoningDetails` holds the raw blocks
  returned by the provider, including signatures.
- Reasoning messages are never sent as content.
- When `__sendReasoning` is `true`, reasoning is sent back to the model with the assistant message
  or function call that follows it. This helps the model follow its own train of thought,
  especially in function call loops such as `addFileImports`.
- Only signed or encrypted reasoning blocks are sent back. Blocks cut off by the output limit have
  no signature and are only kept for display.
- Existing `> reasoning` messages stay in the file but are not sent unless `__sendReasoning` is
  `true`.
- Reasoning is captured from:
  - OpenRouter and other OpenAI compatible APIs that return `reasoning` and `reasoning_details`
  - AWS Bedrock
  - The Anthropic API. Reasoning from the direct Anthropic API is written but not sent back.
- `> reasoning` messages are folded when a file is opened and when a completion adds them. Set
  `convo.foldReasoningMessages` to `false` to turn this off.

### Truncated responses

A response can be cut off because the model reached its max output tokens. When that happens, the
part of the response that was received is written with `@finishReason length` and a comment. If
the model returned only reasoning, an empty assistant message is written, whether or not reasoning
is tracked. Token usage is kept on the message.

```convo
@tokenUsage 384136 / 65536 / $2.847264
@finishReason length
> assistant
Here are the changes for the profile page...

// response truncated - max output tokens reached
```

A `Continue` button appears above the last message when the last assistant message was cut off.
It adds a user message asking the model to continue from where it left off, then completes the
conversation. You can also run `Convo: Continue`.

Empty assistant messages are not sent to the model.

Set `convo.autoContinueTruncated` to `true`, or `__autoContinueTruncated` to `true` in a conversation,
to continue truncated responses automatically. Auto continuing is limited by `convo.maxAutoCompletions`
and the `__maxAutoCompletions` variable. See [Auto continue](#auto-continue).


## Working with Output Blocks

### Code lenses

Recognized output blocks get code lenses directly above them in the editor:

| Block            | Code lenses                                                      |
|------------------|------------------------------------------------------------------|
| `FILE_CONTENT`   | `Open Output`, `Open Diff`, `Copy Output`                        |
| `RUNNABLE_SCRIPT`| `Run Script`, `Run Script and complete`                          |
| `FILE_OP`        | `Preview`                                                        |

- `Open Output` opens the target file. If the file doesn't exist yet, the output diff is shown.
- `Open Diff` opens a diff between the current file and the file after the whole transaction of
  the block is applied.
- `Copy Output` copies the file after the whole transaction of the block to the clipboard.
- `Preview` lists the files a file operation matches. Selecting a file opens it.
- File blocks and file operations can't be applied on their own. Apply their transaction from the
  Transactions view or use `Apply All In File`. See [Editor transactions](#editor-transactions).

Code lenses always read the latest content of the document, so edits you make to a block before
applying it are respected.

Code block paths are resolved relative to the convo file. In new untitled documents, applying
transactions, `Open Diff`, `Copy Output` and `Run Script` ask you to save the file first.

### Messages view

The Convo-Lang activity bar contains a single panel with three sections: Messages, Transactions and
Make. Messages is expanded by default and the other sections are collapsed. The Messages section
lists the user and assistant messages of
the active `.convo` document, plus any other messages that contain blocks, along with any pinned
documents.

Blocks are shown in a tree layout by default. Use the `Show Code Blocks as List` and
`Show Code Blocks as Tree` button in the view title to switch layouts. The layout is saved per
workspace.

- Every block description ends with the 1-based index of the block in the conversation, in
  parentheses. For example `ts (3)` in the tree layout, `ts • src/lib/example.ts (3)` in the list
  layout and `ts • applied (3)` for applied blocks.
- In the tree layout each message with blocks expands into folders based on the target path of its
  blocks, relative to the workspace. Files outside the workspace use their absolute path.
- Folders with a single child folder and no blocks are compacted into one node, such as
  `src/lib/utils`.
- Folders are listed first, then blocks, each sorted alphabetically.
- Scripts are placed at the root of the message. File operations are placed by their `path`, or
  `from` for renames. Glob paths use the folder before the first glob segment.
- The list layout shows each message followed by its blocks.
- The `Go to end` item at the bottom of each document moves the cursor to the end of the convo
  document.
- Each message shows its role, its age (for messages with a time tag) and a block count badge.
  The last message is highlighted.
- Clicking a message or block jumps to it in the document.
- Blocks that have been applied or run are dimmed and marked `applied`, or `ran` for scripts.
  Editing a block doesn't reset its state.
- Applied state is saved per workspace. Set `convo.persistAppliedCodeBlocks` to `false` to keep it
  in memory only.
- Inline actions on file blocks: Open, Diff and Copy.
- Inline actions on script blocks: Run Script and Run Script and Complete.
- Inline action on file operation blocks: Preview.
- Documents can be pinned so they stay in the view while you work in other files. Clicking a
  document item switches the Messages and Transactions views to that document.

### Transactions view

The Transactions view lists the editor transactions and scripts of the document selected in the
Messages view, in the order they are applied.

- Each transaction shows the messages it covers, its number of operations and its status:
  pending, applied, failed with the error, open (not committed) or aborted.
- If a transaction has flush points, its operations are grouped into flush groups.
- Scripts are listed between transactions. Applying runs them after the transaction before them
  is committed.
- Inline actions on transactions: `Review` and `Apply`. `Apply` defaults to `Apply and Stage`.
- Inline actions on operations and scripts are the same as in the Messages view.
- `Apply All In File` in the view title applies every transaction and runs every script of the
  file in order, after a single confirmation. It defaults to `Apply All and Stage`. Open and
  aborted transactions are skipped and applying stops at the first failed transaction.
- Applying transactions that have already been applied shows a warning first. Replaced content
  usually no longer exists, so applying again will likely fail.

### Staging changes in git

Staging the changes in git is the default when applying transactions:

| Where                                     | Default option             |
|-------------------------------------------|----------------------------|
| `Apply` on a transaction                  | `Apply and Stage`          |
| `Apply All In File`                       | `Apply All and Stage`      |
| Guided review                             | `Apply and Stage Accepted` |
| `Convo: Complete and Apply All and Stage` | Stages without a prompt    |

- Files written by a transaction are staged after the transaction is committed.
- `rename` stages the old path, as a deletion, and the new path. `delete` stages the deletions and
  `setMode` stages the changed files.
- Staging uses the built-in git extension. Files outside of a git repository, ignored files and
  staging failures are skipped without a message.
- Staging also stages the convo file the blocks are defined in, so the conversation is committed
  along with the files it produced. The convo file is saved first if it has unsaved changes.
- Scripts are not affected.

### Guided review

The `Review` action on a transaction in the Transactions view walks through every file changed by
the transaction, one file at a time.

- Files are reviewed in the order they first appear in the transaction. A single diff tab is reused
  and is replaced when the review moves to the next file.
- The diff shows the file after the transaction, without rejected blocks.
- Within a file, changes are visited from top to bottom across all blocks.
- Every change has a code lens with a label, such as `block #3 · find-replace · ○ pending`, and
  `Accept` or `Reject` actions for its block. Other changes have a `Go to` action. The kind in the
  label is `full file`, `find-replace`, `append` or `prepend`.
- The code lens of the current change adds `Previous`, `Next`, `Skip File` and `Cancel`. `Finish`
  appears once every block is accepted or rejected.
- Each change is marked with a divider. The current block has a solid divider, highlighted lines
  and a `▶` prefix in its label.
- Rejecting a block removes it from the transaction and rebuilds the diff. Rejected blocks are
  labeled `not applied` and can be accepted again.
- If rejecting a block causes a later find-replace block to fail, that block is labeled
  `✗ transaction fails here` and the status bar shows the error. The review can't finish until the
  transaction builds.
- Blocks start as pending. The status bar shows progress, such as
  `File 1/3 · Block 2/5 ○ · Change 1/3`. Click the status bar item, or press `Ctrl+Alt+\`, to
  toggle the current block between accepted and rejected.
- `Next` on the last change, or `Finish`, opens a dialog with `Apply and Stage Accepted`,
  `Apply Accepted` and `Restart Review`. If any block is still pending, the review jumps to the
  first pending block instead.
- Accepted blocks are committed as a single transaction.
- Rename, delete and setMode operations are reviewed on a final `File Operations` page that lists
  each operation and the files it matches.
- Code lenses in diff editors are controlled by the `diffEditor.codeLens` setting, which is off by
  default. The review turns it on when it starts and restores the previous value when it ends.

| Action         | Keybinding     | Code lens          |
|----------------|----------------|--------------------|
| Next change    | `Ctrl+Alt+]`   | `Next ▶`           |
| Previous change| `Ctrl+Alt+[`   | `◀ Previous`       |
| Skip file      |                | `Skip File`        |
| Accept / reject| `Ctrl+Alt+\`   | `Accept`, `Reject` |
| Go to change   |                | `Go to`            |
| Finish         |                | `Finish`           |
| Cancel         |                | `Cancel`           |


## Commands

All commands are available from the Command Palette. Most also appear as buttons in the editor
title bar of `.convo` files.

### Conversation

| Command                       | ID                         | Keybinding (Win/Linux / macOS)              |
|-------------------------------|----------------------------|---------------------------------------------|
| Convo: Complete               | `convo.complete`           | `Ctrl+R` / `Cmd+R`                          |
| Convo: Complete and Apply All and Stage | `convo.complete-apply-all-stage` | `Ctrl+Alt+R` / `Cmd+Alt+R`        |
| Convo: Complete and Apply All | `convo.complete-apply-all` |                                             |
| Convo: Apply All In File      | `convo.apply-all-in-file`  |                                             |
| Convo: Complete Graph         | `convo.complete-graph`     |                                             |
| Convo: Continue               | `convo.continue`           |                                             |
| Convo: New File               | `convo.new`                | `Shift+Alt+Ctrl+N` / `Shift+Alt+Cmd+N`      |

#### Convo: Complete
- Submits the conversation to the model and appends the response, followed by a new `> user`
  message. The document is saved when the completion finishes. New untitled documents are not
  saved.
- If the active file is not a `.convo` file, the selected text opens in a new convo document and
  is completed there. With no selection, you're offered an example or an empty conversation.
- In `.convo-make-target` files, the file is saved and the make target is rebuilt, continuing its
  conversation.
- If the request fails, the error is appended as a `> result` message. For authentication errors,
  a shortcut to the settings is shown.
- Canceling the completion from the progress notification stops inference and aborts the request.
  Output received so far is written to the document without a new `> user` message. This includes
  partially streamed responses and messages from completed function calls. Function calls are not
  run after canceling.

#### Convo: Complete and Apply All and Stage
- Completes the conversation like `Convo: Complete`, then applies the editor transactions covering
  the last assistant message and runs the scripts of the message in order. Changes and the convo
  file are staged in git. This is the default for `Ctrl+Alt+R` / `Cmd+Alt+R` and the editor title
  button.
- Transactions are applied without confirmation. If a transaction fails, nothing in it is written
  and no further steps are applied.
- Open and aborted transactions are skipped.
- Scripts still ask for confirmation unless `convo.alwaysRunOutputScripts` is `true`.
- Nothing is applied if the completion fails or is cancelled.
- In new untitled documents, nothing is applied and you're asked to save the file first.
- See [Staging changes in git](#staging-changes-in-git).

#### Convo: Complete and Apply All
Same as `Convo: Complete and Apply All and Stage`, without staging.

#### Convo: Apply All In File
Applies every editor transaction and runs every script of the convo file in order after a single
confirmation. Defaults to `Apply All and Stage`. See [Transactions view](#transactions-view).

#### Convo: Complete Graph
Runs the conversation as a node graph and appends the result.

#### Convo: Continue
Asks the model to continue a response cut off by the output limit. It adds a user message to the
end of the document and completes the conversation. If the document ends with an empty user
message, the request is added to it. See [Truncated responses](#truncated-responses).

#### Convo: New File
Opens a new untitled `.convo` document with an empty `> user` message. The document is not saved
automatically, including after completions.

### Templates and Forking

| Command                       | ID                             | Keybinding (Win/Linux / macOS)   |
|-------------------------------|--------------------------------|----------------------------------|
| Convo: Extend Template        | `convo.extend-template`        | `Ctrl+Shift+M` / `Cmd+Shift+M`   |
| Convo: Extend Template Named  | `convo.extend-template-named`  | `Ctrl+Shift+K` / `Cmd+Shift+K`   |
| Convo: Fork                   | `convo.split`                  |                                  |
| Convo: Complete Fork          | `convo.split-complete`         | `Ctrl+Shift+R` / `Cmd+Shift+R`   |

#### Convo: Extend Template
Creates a new dated convo file in the same directory that imports the current file using
`!template`. The current file is saved first if it has unsaved changes.

- If the current file already extends one or more templates with `!template`, the new file
  extends the same templates instead. Import paths are rebuilt relative to the directory.
- A leading `_` in the template file name is dropped. For example, `_frontend.convo` produces
  `frontend-YYYY-MM-DD-0001.convo`.
- Numbers increase per day and are shared between named and unnamed files.

#### Convo: Extend Template Named
Same as Extend Template, but asks for a name that is appended to the file name, such as
`frontend-2026-11-06-0001-convert_to_tailwinds.convo`. Characters other than letters, numbers,
`_` and `-` are replaced with `_`.

#### Convo: Fork
Copies the conversation, or the current selection, to a new dated file next to the original and
opens it. Unsaved documents are forked to a new untitled document.

#### Convo: Complete Fork
Forks the conversation and immediately completes the fork. In `.convo-make-target` files, it
rebuilds the target from scratch instead of continuing the conversation.

### Questions

| Command                        | ID                              | Keybinding (Win/Linux / macOS)               |
|--------------------------------|---------------------------------|----------------------------------------------|
| Convo: Answer Questions        | `convo.answer-questions`        | `Ctrl+Alt+Shift+L` / `Cmd+Alt+Shift+L`       |
| Convo: Answer Questions Split  | `convo.answer-questions-split`  | `Ctrl+Shift+L` / `Cmd+Shift+L`               |

#### Convo: Answer Questions
Finds the numbered items in the last assistant message, such as `1.` or `**2.**`. Numbers
prefixed with `Q` or `q` are also found, such as `Q1.`, `q2:` or `Q 3)`. It then adds matching
numbered placeholders in a user message at the end of the document and places the cursor after
the first one. If the document already ends with a user message after the assistant message, the
placeholders are added to it.

- Placeholders always use plain numbers, such as `1. `, even when the questions use a `Q` prefix.
- Questions with the same number, such as `1.` and `Q1.`, are only added once.

#### Convo: Answer Questions Split
- Splits the editor if the document isn't already shown twice.
- Collapses the side bar and sizes the left editor to 2/3 of the window.
- Moves the cursor in the left editor to the `> assistant` line of the last assistant message and
  scrolls that line to the top of the editor. The left editor is the one in the leftmost group
  showing the document.
- Focuses the right editor and enables word wrap.
- Runs Answer Questions in the right editor.

### Screenshots

| Command                  | ID                | Keybinding (Win/Linux / macOS)               |
|--------------------------|-------------------|----------------------------------------------|
| Convo: Take Screenshot   | `convo.screenshot`| `Ctrl+Alt+Shift+S` / `Cmd+Alt+Shift+S`       |

#### Convo: Take Screenshot
Captures a screenshot and inserts it into the active convo file as a markdown image with a base64
data URL. A camera button is also shown in the editor title bar of `.convo` files.

- Choose what to capture:
    - `All screens`
    - `A specific screen`, followed by a list of screens such as `Display 1 (1920x1080)`
    - `Select an area`, which lets you drag a selection. Press `Esc` to cancel.
- The capture starts 500ms after the picker closes so it is not part of the screenshot.
- If the cursor is on a blank line the image is inserted there, otherwise it is inserted on a new
  line below the current line. The alt text is selected so you can type a description. Press `Tab`
  to move past the image.
- The image format is set by `convo.screenshotFormat`, `jpg` by default. Use `png` for lossless
  images at the cost of larger convo files.
- Nothing happens if the active editor is not a convo file.
- Screenshots are only supported on macOS and use the built-in `screencapture` command. VS Code
  must be allowed to record the screen in System Settings → Privacy & Security → Screen Recording.
  Without the permission macOS only captures the desktop background.

### Inspect and Debug

| Command                           | ID                  | Description                                                              |
|-----------------------------------|---------------------|--------------------------------------------------------------------------|
| Convo: Parse                      | `convo.parse`       | Parses the conversation and shows the message objects as JSON            |
| Convo: Flatten                    | `convo.text`        | Shows the conversation with all expressions evaluated                    |
| Convo: Flat Message Objects       | `convo.flat`        | Shows the flattened conversation as JSON. Useful for UI bindings         |
| Convo: Flat Message Objects All   | `convo.flat-all`    | Same as above, but keeps all messages and ignores node processing        |
| Convo: Message Objects            | `convo.messages`    | Shows the internal message state as JSON                                 |
| Convo: Vars                       | `convo.vars`        | Evaluates the conversation and shows the resulting variables             |
| Convo: Convert                    | `convo.convert`     | Converts the conversation into the native request format of the model    |
| Convo: Modules                    | `convo.modules`     | Shows the modules loaded by the conversation, useful for debugging imports |
| Convo: Estimate Tokens            | `convo.estimate-tokens` | Estimates the token count of the conversation and each of its imports. See [Token estimates](#token-estimates) |
| Convo: List Models                | `convo.list-models` | Lists all registered models as JSON                                      |

Results open in a new editor tab. Flatten, Flat Message Objects, Message Objects, Vars and Modules
read the saved file, so save before running them. Parse and Convert use the current editor content
or selection. Estimate Tokens shows its results as code lenses and requires the file to be saved.

### Code Blocks

| Command                                | ID                                         | Description                                                    |
|----------------------------------------|--------------------------------------------|----------------------------------------------------------------|
| Convo: Refresh code blocks             | `convo.code-blocks-refresh`                | Refreshes the Code Blocks view                                 |
| Convo: Show Code Blocks as Tree        | `convo.code-blocks-view-tree`              | Shows blocks in a folder tree based on their target paths      |
| Convo: Show Code Blocks as List        | `convo.code-blocks-view-flat`              | Shows blocks in a flat list under each message                 |
| Convo: Switch Code Block View          | `convo.code-block-view-switch`             | Picks the convo document shown in the Code Blocks view         |
| Convo: Pin Code Block View             | `convo.code-block-view-pin`                | Pins a document to the Code Blocks view                        |
| Convo: Unpin Code Block View           | `convo.code-block-view-unpin`              | Unpins a document from the Code Blocks view                    |
| Convo: Apply Transaction               | `convo.transaction-apply`                  | Applies an editor transaction                                  |
| Convo: Review Transaction              | `convo.transaction-review`                 | Starts a guided review of an editor transaction                |
| Convo: Review Next Change              | `convo.code-block-review-next`             | Moves to the next change or file (`Ctrl+Alt+]`)                |
| Convo: Review Previous Change          | `convo.code-block-review-previous`         | Moves to the previous change or file (`Ctrl+Alt+[`)            |
| Convo: Review Skip File                | `convo.code-block-review-skip-file`        | Jumps to the first change of the next file                     |
| Convo: Review Toggle Accept            | `convo.code-block-review-toggle-accept`    | Accepts or rejects the current block (`Ctrl+Alt+\`)            |
| Convo: Review Finish                   | `convo.code-block-review-finish`           | Opens the apply dialog once no block is pending                |
| Convo: Review Cancel                   | `convo.code-block-review-cancel`           | Ends the review and closes the diff                            |
| Convo: Open Output                     | `convo.code-block-panel-tag-open`          | Opens the target file of a file block                          |
| Convo: Open Output Diff                | `convo.code-block-panel-tag-diff`          | Diffs a file against the file after the block's transaction    |
| Convo: Copy Output                     | `convo.code-block-panel-tag-copy`          | Copies the output of a file block                              |
| Convo: Preview File Operation          | `convo.file-op-preview`                    | Lists the files matched by a `FILE_OP` block                   |
| Convo: Run Script                      | `convo.output-tag-execute-shell`           | Runs a script block and appends its output                     |
| Convo: Run Script and Complete         | `convo.output-tag-execute-shell-complete`  | Runs a script block, appends its output and completes          |

These commands are mainly used from the Code Blocks view and code lenses. See
[Working with Output Blocks](#working-with-output-blocks).

### Convo-Make

| Command                        | ID                                  | Description                                              |
|--------------------------------|-------------------------------------|----------------------------------------------------------|
| Convo: Make                    | `convo.make`                        | Runs the Convo-Make build of the active or selected make file |
| Convo: Make Stop               | `convo.make-stop`                   | Stops active builds                                      |
| Convo: Make Targets            | `convo.make-targets`                | Shows the parsed targets of a make file as JSON          |
| Convo: Refresh make targets    | `convo.refresh-make-targets`        | Rescans the workspace for make files                     |
| Convo: Make Open               | `convo.make-open`                   | Opens a make file                                        |
| Convo: Make Sync               | `convo.make-sync`                   | Syncs all target caches with their current outputs       |
| Convo: Make Delete All         | `convo.make-delete-all`             | Moves all outputs of a build to the trash after two confirmations |
| Convo: Open Make Target        | `convo.make-target-open`            | Opens the output file of a target                        |
| Convo: Make Single File        | `convo.make-target-single`          | Rebuilds a single target                                 |
| Convo: Build Review Single File| `convo.make-target-single-review`   | Rebuilds a single target with review forced              |
| Convo: Sync target with output | `convo.make-target-sync`            | Syncs a target's cache with its current output           |
| Convo: Open target convo       | `convo.make-target-open-convo`      | Opens the conversation used to generate a target         |
| Convo: Delete Make Target      | `convo.make-target-delete`          | Moves a target's output to the trash                     |

### Misc

| Command              | ID                    | Description                                  |
|----------------------|-----------------------|----------------------------------------------|
| Convo: Override Std Import | `convo.override-std-import` | Copies a built-in `std://` import to `@/.convo/std` so it can be customized |
| Convo: Open Settings | `convo.open-settings` | Opens the Convo-Lang extension settings      |


## Editor Features

### Syntax highlighting
- Full highlighting for `.convo`, `.convo-make` and `.convo-make-target` files.
- Embedded Convo is highlighted in:
    - JS/TS/JSX/TSX template literals tagged with a `convo*` function or preceded by `/*convo*/`
    - Python strings starting with `"""*convo*`
    - Markdown fenced code blocks with the `convo` language
- Fenced code blocks inside convo files are highlighted for JSON, XML, JS, TS, SQL, shell, Python,
  HTML, CSS, YAML, TOML, diff, GraphQL, CSV and TSV.
- CSV and TSV columns are colored in a repeating cycle of 8 colors. Quoted CSV values are treated
  as a single column.

### Markdown preview
Convo code blocks in Markdown files are syntax highlighted in the built-in Markdown preview, using
light or dark colors to match your theme.

### Path autocomplete
- Typing `@import ./`, `@import @/` or `{{@./` suggests workspace files using fuzzy matching on their path.
- Import paths that climb up to the project root are inserted as `@/` paths. Paths that don't reach
  the project root stay relative.
- Non-convo files inserted after `@import` get the `!file` modifier added automatically.
- Hidden files and the `.git`, `node_modules`, `dist`, `out` and `build` folders are excluded.
- Git ignored files and folders are excluded by default, so large ignored folders don't slow down
  autocomplete. Files are listed using `git ls-files` and cached for a few seconds. If the folder is
  not a git repository the workspace is scanned instead. Set `convo.ignoreGitIgnoredPaths` to
  `false` to include git ignored files.

### At path autocomplete and links
`@/` and `@(ALIAS_NAME)/` paths can be written anywhere in a convo file, such as in a prompt:
`Take a look at the @/packages/common/stuff.ts`

- Typing `@/` or `@(ALIAS_NAME)/` starts path autocomplete. The `@` must be at the start of a line
  or follow whitespace, `(`, `"`, `'` or a backtick. Only the path is inserted.
- Every `@/` and `@(ALIAS_NAME)/` path is a link. Ctrl/Cmd+click opens it. Trailing punctuation
  (`.,;:!?`) is not part of the link and links are created whether or not the file exists.
- Autocomplete and links apply to the whole file, including fenced code blocks. `@import` lines use
  the import autocomplete and links.
- Hidden files, excluded folders and git ignored files are skipped the same way as import path
  autocomplete.
- Aliases are resolved as described in
  [Project Root and Import Aliases](#project-root-and-import-aliases).

### Std import autocomplete
- Typing `@import std://` suggests the names of all built-in std imports, such as `file-blocks.convo`
  and `web-search.convo`.
- Custom std imports, files in the `.convo/std` folder of the project root, are also suggested. This
  includes files in sub folders, such as `my/prompt.convo`.
- A custom file with the same name as a built-in import is only listed once. See
  [Overriding Std Imports](#overriding-std-imports).

### Clickable imports
- `@import` paths are links. Relative paths resolve from the convo file. `@/` and `@(ALIAS_NAME)/`
  paths resolve from the project root.
- `std://` imports open as read-only virtual documents so you can see what they contain. If the
  import is overridden, the override file opens instead. See [Overriding Std Imports](#overriding-std-imports).

### Image paste
- Pasting an image, or an image file, into a convo file inserts it as a Markdown image with a
  base64 data URL, such as `![image](data:image/png;base64,...)`. The alt text is selected so you
  can type a description.
- Pressing `Tab` while the cursor is inside the alt text moves the cursor to a new line after the
  image.

### Image code lenses
Markdown images in convo files, such as `![login screen](./login.png)`, get code lenses above
them.

| Source                         | Code lenses                  |
|--------------------------------|------------------------------|
| Data URL                       | `Preview`, `Save`, `Save As` |
| Remote `http(s)://` URL        | `Preview`, `Save As`         |
| Local path                     | `Preview`                    |

- `Preview` opens the image in a panel beside the editor, along with its alt text, MIME type and
  size. The same panel is reused for every preview.
- `Save` writes the image next to the convo file. The alt text is used as the file name, such as
  `login_screen.png`. If the alt text is `image` or the file already exists, a dated name such as
  `image-2026-11-06-0001.png` is used. The markdown is not changed.
- `Save As` shows a save dialog, then asks whether to replace the image URL with the relative path
  of the saved file.
- Each image also gets a lens showing its type and size, such as `png · 245 KB`. For data URLs the
  size is the decoded size. For remote images the size is shown after the image has been previewed
  or saved.
- Local paths are resolved relative to the convo file. `@/` and `@(ALIAS_NAME)/` paths are resolved
  from the project root.
- Saving requires the convo file to be saved.
- Set `convo.showImageCodeLens` to `false` to hide the lenses.

### Auto closing XML tags
Typing the `>` of an opening XML tag, such as `<context>`, inserts the matching closing tag after
the cursor. This works in convo files and in embedded Convo regions.

### Folding
- Each message, from one `>` line to the next, can be folded.
- XML tags that span multiple lines can be folded.
- `> reasoning` messages are folded automatically unless `convo.foldReasoningMessages` is `false`.

### Message buttons
Code lens buttons are shown above the last message of a conversation, whatever its role:

- `Complete` runs `Convo: Complete`
- `Continue` runs `Convo: Continue`. It is only shown when the last assistant message was cut off
  by the output limit.
- `Convert` runs `Convo: Convert`
- `Flatten` runs `Convo: Flatten`
- `Estimate Tokens` runs `Convo: Estimate Tokens`
- `Answer Questions` runs `Convo: Answer Questions Split`. It is only shown when the last
  assistant message contains numbered questions.

Set `convo.showMessageCodeLens` to `false` to hide the buttons. Token estimates are still shown.

### Token estimates
`Convo: Estimate Tokens` estimates the number of tokens sent to the model.

- The conversation is converted to the native request format of the target model, like
  `Convo: Convert`. The length of every string value in the request is counted, JSON syntax is
  skipped, and the count is divided by 4.
- Each image counts as 1,000 tokens.
- The total is shown as a code lens above the last message, after the message buttons,
  such as `~12,300 tokens`. The tooltip shows the character and image counts.
- Each `@import` line in the document gets its own estimate. The import is converted by itself
  using the model of the conversation. Nested imports are included in the count of their parent.
- Estimates are cleared when the document is edited, including edits made by completions and
  script output. Click an estimate to run it again.
- The file must be saved before estimating.
- Estimates are approximate. Actual counts depend on the tokenizer of the model.

### Background completions
- Completions keep running while you work in other files.
- Visible editors of the document scroll to the end as content is added.
- Saved documents are saved when the completion finishes. New untitled documents are not saved.
- If the response can't be applied to the document, it opens in a new untitled document beside
  the editor so nothing is lost.


## Desktop Notifications

Completions run in the background, so the extension can send a native OS notification when one
finishes. Desktop notifications are off by default. Set `convo.desktopNotifications` to `true` to
turn them on.

`convo.desktopNotificationsWhen` controls when a notification is sent:

| Value              | Description                                                                          |
|--------------------|--------------------------------------------------------------------------------------|
| `unfocused`        | Default. Only when the VS Code window is not focused                                 |
| `inactiveDocument` | When the completed document is not in the active editor, even if the window is focused |
| `always`           | For every completion                                                                 |

The notification contains:

- The title `Convo-Lang` and the name of the completed file
- The first 100 characters of the response
- The token usage of the response, taken from its `@tokenUsage` tag, if present

How notifications are sent depends on the platform:

| Platform | Sent using                                                                                         |
|----------|----------------------------------------------------------------------------------------------------|
| macOS    | `terminal-notifier` if installed, otherwise `osascript`                                            |
| Linux    | `notify-send`, usually provided by the `libnotify-bin` package                                     |
| Windows  | A PowerShell toast notification                                                                    |

- On macOS, clicking a `terminal-notifier` notification focuses VS Code and opens the completed
  conversation. Install it using `brew install terminal-notifier`. Notifications sent using
  `osascript` can not run an action when clicked.
- Desktop notifications are sent in addition to the in-editor `Completion finished` notification
  controlled by `convo.notifyOnCompletion`.
- A notification is sent when the completion finishes, including completions started with
  `Convo: Complete and Apply All`, before blocks are applied. Failed and canceled completions do
  not send notifications.
- If a notification can not be sent, such as when `notify-send` is not installed, a warning is shown
  once per session.


## Convo-Make in VSCode

The Make section of the Convo-Lang activity bar lists the Convo-Make files (`*make.convo`) in
the workspace, skipping files ignored by git. Each build expands to its targets. Inline actions
let you:

- build, stop or open a make file
- sync or delete all outputs of a build
- open, rebuild, review-rebuild, sync or delete a single target
- open the conversation used to generate a target

Opening a `.convo-make-target` file and pressing `Ctrl+R` / `Cmd+R` continues that target's
conversation and rebuilds it. `Ctrl+Shift+R` / `Cmd+Shift+R` rebuilds it from scratch.


## Model Support

Convo-Lang works with the following providers. Set the model with `convo.defaultModel` or the
`__model` variable in a conversation.

- **OpenAI** - https://platform.openai.com/docs/models
- **OpenRouter** - 400+ models including Claude, Gemini, Grok, DeepSeek, Llama, Mistral and
  Qwen - https://openrouter.ai/models
- **AWS Bedrock** - https://aws.amazon.com/bedrock/
- **Local LLMs and OpenAI compatible APIs**, for example:
    - LM Studio - https://lmstudio.ai/docs/app/api/endpoints/openai
    - Ollama - https://ollama.com/blog/openai-compatibility
    - Llama.cpp - https://github.com/ggml-org/llama.cpp/tree/master/tools/server

Any OpenAI compatible provider will work. Point `convo.openAiBaseUrl` at the provider and set
`convo.openAiApiKey`.

Run `Convo: List Models` to see every registered model.


## About Convo-Lang

Convo-Lang is an AI-native programming language and runtime for building prompts, agents and
LLM-powered applications. It combines plain-text conversations with variables, functions, tools,
typed JSON responses, imports, graphs and more. The same `.convo` files can run in VSCode, from
the CLI, or in JavaScript and TypeScript applications.

- Convo-Lang tutorial - [https://learn.convo-lang.ai](https://learn.convo-lang.ai)
- Convo-Lang core docs - [https://github.com/convo-lang/convo-lang](https://github.com/convo-lang/convo-lang)
- Convo-Lang package - [https://www.npmjs.com/package/@convo-lang/convo-lang](https://www.npmjs.com/package/@convo-lang/convo-lang)
- Convo CLI - [https://www.npmjs.com/package/@convo-lang/convo-lang-cli](https://www.npmjs.com/package/@convo-lang/convo-lang-cli)
- The Human Harness, the ideas behind this extension - [https://github.com/convo-lang/convo-lang#the-human-harness](https://github.com/convo-lang/convo-lang#the-human-harness)


## Contact

Email - doc@convo-lang.ai

Join our sub Reddit - https://www.reddit.com/r/ConvoLang/

Join our Discord Server - https://discord.gg/GyXp8Dsa

X - https://x.com/ConvoLang
