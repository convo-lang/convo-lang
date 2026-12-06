import { convoRoles, getConvoTag, parseConvoCode } from '@convo-lang/convo-lang';
import { getErrorMessage } from '@iyio/common';
import { spawn } from 'child_process';
import * as path from 'path';
import { TextDocument, env, window, workspace } from 'vscode';

const notificationTitle='Convo-Lang';
const maxPreviewLength=100;

type DesktopNotificationWhen='unfocused'|'inactiveDocument'|'always';

/**
 * PowerShell script that displays a toast. The title and body are read from environment variables
 * to avoid escaping. The PowerShell app id is used since toasts from unregistered app ids are not
 * displayed on all versions of Windows.
 */
const windowsToastScript=`
[Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime] > $null
$t=[Windows.UI.Notifications.ToastNotificationManager]::GetTemplateContent([Windows.UI.Notifications.ToastTemplateType]::ToastText02)
$n=$t.GetElementsByTagName('text')
$n.Item(0).AppendChild($t.CreateTextNode($env:CONVO_NOTIFY_TITLE)) > $null
$n.Item(1).AppendChild($t.CreateTextNode($env:CONVO_NOTIFY_BODY)) > $null
$appId='{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\\WindowsPowerShell\\v1.0\\powershell.exe'
[Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier($appId).Show([Windows.UI.Notifications.ToastNotification]::new($t))
`;

let warned=false;

/**
 * Sends a native desktop notification when a completion finishes. Does nothing unless
 * `convo.desktopNotifications` is true. `convo.desktopNotificationsWhen` controls when
 * notifications are sent. The notification contains the file name, the start of the response and
 * the `@tokenUsage` of the response if present.
 * @param fromOffset Only assistant messages starting at or after this offset are summarized
 */
export const notifyDesktopCompletionAsync=async (document:TextDocument,fromOffset=0):Promise<void>=>{
    const config=workspace.getConfiguration('convo');
    if(!config.get<boolean>('desktopNotifications',false)){
        return;
    }

    const when=config.get<DesktopNotificationWhen>('desktopNotificationsWhen','unfocused');
    const isActive=window.activeTextEditor?.document.uri.toString()===document.uri.toString();
    if((when==='unfocused' && window.state.focused) || (when==='inactiveDocument' && isActive)){
        return;
    }

    const {preview,tokenUsage}=getResponseSummary(document,fromOffset);
    const body=[
        `Completion finished: ${path.basename(document.fileName)}`,
        preview,
        tokenUsage?`Tokens: ${tokenUsage}`:undefined,
    ].filter(Boolean).join('\n');

    const openUrl=document.uri.scheme==='file'?`${env.uriScheme}://file${encodeURI(document.uri.fsPath)}`:undefined;

    try{
        await sendAsync(notificationTitle,body,openUrl);
    }catch(ex){
        console.error('Failed to send desktop notification',ex);
        if(!warned){
            warned=true;
            void window.showWarningMessage(`Unable to send desktop notification. ${getErrorMessage(ex)}`);
        }
    }
}

/**
 * Returns a preview of the last assistant message starting at or after the given offset and its
 * token usage
 */
const getResponseSummary=(document:TextDocument,fromOffset:number):{preview?:string,tokenUsage?:string}=>{
    const messages=parseConvoCode(document.getText()).result??[];
    for(let i=messages.length-1;i>=0;i--){
        const m=messages[i];
        if(m?.role!==convoRoles.assistant || (m.s??0)<fromOffset){
            continue;
        }
        const content=(m.content??'').replace(/\s+/g,' ').trim();
        return {
            preview:content.length>maxPreviewLength?`${content.substring(0,maxPreviewLength)}…`:content||undefined,
            tokenUsage:getConvoTag(m.tags,'tokenUsage')?.value?.trim()||undefined,
        };
    }
    return {};
}

const sendAsync=async (title:string,body:string,openUrl:string|undefined):Promise<void>=>{
    switch(process.platform){

        case 'darwin':
            // terminal-notifier supports opening a URL on click, which focuses VS Code
            if(openUrl){
                try{
                    await runAsync('terminal-notifier',['-title',title,'-message',body,'-open',openUrl]);
                    return;
                }catch(ex){
                    if((ex as any)?.code!=='ENOENT'){
                        throw ex;
                    }
                }
            }
            await runAsync('osascript',[
                '-e','on run argv',
                '-e','display notification (item 2 of argv) with title (item 1 of argv)',
                '-e','end run',
                title,
                body,
            ]);
            return;

        case 'win32':
            await runAsync(
                'powershell.exe',
                ['-NoProfile','-NonInteractive','-Command','-'],
                {input:windowsToastScript,env:{CONVO_NOTIFY_TITLE:title,CONVO_NOTIFY_BODY:body}}
            );
            return;

        default:
            await runAsync('notify-send',['-a',title,title,body]);
            return;
    }
}

const runAsync=(
    command:string,
    args:string[],
    options?:{input?:string,env?:Record<string,string>}
):Promise<void>=>new Promise((resolve,reject)=>{
    const child=spawn(command,args,{
        stdio:['pipe','ignore','pipe'],
        env:{...process.env,...options?.env},
    });
    let stderr='';
    child.stderr?.on('data',d=>{
        stderr+=d.toString();
    });
    child.on('error',reject);
    child.on('close',code=>{
        if(code===0){
            resolve();
        }else{
            reject(new Error(`${command} exited with code ${code}. ${stderr.trim()}`));
        }
    });
    child.stdin?.end(options?.input);
});
