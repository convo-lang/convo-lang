import { getErrorMessage } from '@iyio/common';
import { spawn } from 'child_process';
import * as fs from 'fs/promises';
import * as os from 'os';
import * as path from 'path';
import { ExtensionContext, Position, QuickPickItem, Range, Selection, TextEditorRevealType, WorkspaceEdit, commands, window, workspace } from 'vscode';
import { ConvoExt } from './ConvoExt.js';
import { extToMime, pastedAltText } from './register-image-paste-handler.js';

/**
 * Time to wait after the quick pick closes so it is not part of the screenshot
 */
const captureDelayMs=500;

type ScreenshotFormat='jpg'|'png';

interface ScreenInfo
{
    name?:string;
    width:number;
    height:number;
}

interface CaptureModeItem extends QuickPickItem
{
    mode:'all'|'screen'|'area';
}

interface CaptureScreenItem extends QuickPickItem
{
    args:string[];
}

/**
 * JXA script that prints the screens of the system as JSON. Screens are in the same order as the
 * display numbers used by `screencapture -D`.
 */
const listScreensScript=`
ObjC.import('AppKit');
const screens=$.NSScreen.screens;
const result=[];
for(let i=0;i<screens.count;i++){
    const screen=screens.objectAtIndex(i);
    let name;
    try{name=ObjC.unwrap(screen.localizedName);}catch(e){}
    result.push({
        name:name,
        width:Math.round(screen.frame.size.width),
        height:Math.round(screen.frame.size.height),
    });
}
JSON.stringify(result);
`;

/**
 * Registers the `convo.screenshot` command. The command lets the user capture all screens, a
 * specific screen or a selected area of the screen using the macOS `screencapture` command. The
 * image is inserted into the active convo file as a markdown data URL image with the alt text
 * selected. If the cursor is not on a blank line the image is inserted on a new line below the
 * current line. The image format is controlled by the `convo.screenshotFormat` setting.
 */
export const registerScreenshotCommand=(context:ExtensionContext,ext:ConvoExt)=>{
    context.subscriptions.push(commands.registerCommand('convo.screenshot',screenshotAsync));
}

const screenshotAsync=async ()=>{
    const editor=window.activeTextEditor;
    const document=editor?.document;
    if(!editor || document?.languageId!=='source.convo'){
        return;
    }

    if(process.platform!=='darwin'){
        void window.showWarningMessage('Convo: Take Screenshot is only supported on macOS');
        return;
    }

    const captureArgs=await pickCaptureArgsAsync();
    if(!captureArgs){
        return;
    }

    const format=workspace.getConfiguration('convo').get<ScreenshotFormat>('screenshotFormat','jpg')==='png'?'png':'jpg';
    const file=path.join(os.tmpdir(),`convo-screenshot-${Date.now()}.${format}`);

    try{
        await new Promise(r=>setTimeout(r,captureDelayMs));
        await runAsync('screencapture',['-x','-t',format,...captureArgs,file]);

        let bytes:Buffer;
        try{
            bytes=await fs.readFile(file);
        }catch{
            // no file is written when the user cancels area selection
            return;
        }

        const mime=extToMime[`.${format}`]??'image/jpeg';
        await insertImageAsync(editor.document,editor,`![${pastedAltText}](data:${mime};base64,${bytes.toString('base64')})`);
    }catch(ex){
        void window.showErrorMessage(`Failed to take screenshot. ${getErrorMessage(ex)}`);
    }finally{
        await fs.rm(file,{force:true});
    }
}

/**
 * Asks the user what to capture and returns the matching `screencapture` arguments. Returns
 * undefined if the user cancels.
 */
const pickCaptureArgsAsync=async ():Promise<string[]|undefined>=>{
    const item=await window.showQuickPick<CaptureModeItem>([
        {label:'All screens',mode:'all'},
        {label:'A specific screen',mode:'screen'},
        {label:'Select an area',mode:'area'},
    ],{placeHolder:'What do you want to capture?'});

    switch(item?.mode){

        case 'all':
            return [];

        case 'area':
            return ['-i','-s'];

        case 'screen':{
            const screens=await getScreensAsync();
            if(!screens.length){
                void window.showErrorMessage('Unable to find any screens');
                return undefined;
            }
            const screen=await window.showQuickPick<CaptureScreenItem>(
                screens.map((s,i)=>({
                    label:`Display ${i+1} (${s.width}x${s.height})`,
                    description:s.name,
                    args:['-D',`${i+1}`],
                })),
                {placeHolder:'Select a screen to capture'}
            );
            return screen?.args;
        }

        default:
            return undefined;
    }
}

const getScreensAsync=async ():Promise<ScreenInfo[]>=>{
    try{
        const output=await runAsync('osascript',['-l','JavaScript','-e',listScreensScript]);
        return JSON.parse(output.trim());
    }catch(ex){
        console.error('Failed to list screens',ex);
        return [];
    }
}

/**
 * Inserts the markdown at the cursor if the cursor is on a blank line, otherwise on a new line
 * below the cursor line. The alt text of the image is selected.
 */
const insertImageAsync=async (document:import('vscode').TextDocument,editor:import('vscode').TextEditor,markdown:string):Promise<void>=>{
    const target=window.visibleTextEditors.find(e=>e.document===document);
    const active:Position=(target??editor).selection.active;
    const line=document.lineAt(active.line);
    const blank=!line.text.trim();

    const at=blank?active:line.range.end;
    const text=blank?markdown:`\n${markdown}`;
    const imageStart=document.offsetAt(at)+text.length-markdown.length;

    const edit=new WorkspaceEdit();
    edit.insert(document.uri,at,text);
    if(!await workspace.applyEdit(edit)){
        void window.showErrorMessage('Failed to insert screenshot');
        return;
    }

    if(target){
        const altStart=document.positionAt(imageStart+2);
        const altEnd=document.positionAt(imageStart+2+pastedAltText.length);
        target.selection=new Selection(altStart,altEnd);
        target.revealRange(new Range(altStart,altStart),TextEditorRevealType.InCenterIfOutsideViewport);
    }
}

const runAsync=(command:string,args:string[]):Promise<string>=>new Promise((resolve,reject)=>{
    const child=spawn(command,args,{stdio:['ignore','pipe','pipe']});
    let stdout='';
    let stderr='';
    child.stdout.on('data',d=>{
        stdout+=d.toString();
    });
    child.stderr.on('data',d=>{
        stderr+=d.toString();
    });
    child.on('error',reject);
    child.on('close',code=>{
        if(code===0){
            resolve(stdout);
        }else{
            reject(new Error(`${command} exited with code ${code}. ${stderr.trim()}`));
        }
    });
});
