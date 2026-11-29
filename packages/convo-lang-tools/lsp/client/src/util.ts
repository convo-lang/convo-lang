import * as vscode from 'vscode';

/**
 * Returns true if the document of the given uri is saved to disk. If not, a message is displayed
 * asking the user to save the document first.
 */
export const requireSavedDocument=(uri:vscode.Uri|undefined):boolean=>{
    if(uri?.scheme==='file'){
        return true;
    }
    void vscode.window.showWarningMessage('Save the convo file before using its code blocks. Code block paths are resolved relative to the saved file.');
    return false;
}

export const revealDocumentEndAsync=async (editor:vscode.TextEditor):Promise<void>=>{
    const doc=editor.document;
    const end=doc.positionAt(doc.getText().length);
    editor.selection=new vscode.Selection(end,end);
    editor.revealRange(new vscode.Range(end,end),vscode.TextEditorRevealType.Default);
}

/**
 * Scrolls all visible editors of the given document to the end without changing focus
 */
export const revealDocumentInVisibleEditorsAsync=async (document:vscode.TextDocument):Promise<void>=>{
    const uri=document.uri.toString();
    for(const editor of vscode.window.visibleTextEditors){
        if(editor.document.uri.toString()===uri){
            await revealDocumentEndAsync(editor);
        }
    }
}

/**
 * Returns the index of the `>` character starting the message at the given index
 */
export const getRoleIndex=(text:string,index:number):number=>{
    if(text[index]==='>'){
        return index;
    }
    const reg=/((\n|^)[ \t]*)>/g;
    reg.lastIndex=index;
    const match=reg.exec(text);
    return match?match.index+(match[1]?.length??0):index;
}

export const timeSince = (dateString: string,justNowMax?:number): string => {
    return timeSinceNext(dateString,justNowMax).label;
};

export const timeSinceNext = (dateString: string,justNowMax=60000): {label:string,nextInterval:number|undefined} => {
    if(!dateString){
        return {label:'never',nextInterval:undefined};
    }
    const d = new Date(dateString);
    if (isNaN(d.getTime())) return {label:dateString,nextInterval:undefined};
    const now = Date.now();
    let diff = now - d.getTime();
    if (diff < justNowMax) return {label:'just now',nextInterval:justNowMax};

    const seconds = Math.floor(diff / 1000);
    if (seconds < 60) return {label:`${seconds} ${seconds === 1 ? 'second' : 'seconds'} ago`,nextInterval:1000}

    const minutes = Math.floor(seconds / 60);
    if (minutes < 60) return {label:`${minutes} ${minutes === 1 ? 'minute' : 'minutes'} ago`,nextInterval:60000}

    const hours = Math.floor(minutes / 60);
    if (hours < 24) return {label:`${hours} ${hours === 1 ? 'hour' : 'hours'} ago`,nextInterval:60000*60}

    const days = Math.floor(hours / 24);
    const monthMs = 30 * 24 * 60 * 60 * 1000;
    if (diff < monthMs) return {label:`${days} ${days === 1 ? 'day' : 'days'} ago`,nextInterval:60000*60*24}

    return {label:d.toLocaleDateString(),nextInterval:60000*60*24}
};