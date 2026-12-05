import { isConvoProjectPath } from '@convo-lang/convo-lang';
import { getDirectoryName, getUriProtocol, isRooted, joinPaths, normalizePath } from '@iyio/common';
import * as path from 'path';
import { DocumentLink, DocumentLinkProvider, Range, TextDocument, Uri } from 'vscode';
import { resolveConvoPath } from './project-config.js';
import { getStdImportOverrideFile } from './std-import-override.js';

export const convoVirtualDocumentScheme='convo-virtual-file';

export class ConvoDocumentLinkProvider implements DocumentLinkProvider
{
    provideDocumentLinks(document:TextDocument):DocumentLink[]
    {
        const links:DocumentLink[]=[];
        const regex=/(^[ \t]*@import[ \t]+)(.*)/g;
        for(let line=0;line<document.lineCount;line++){
            const text=document.lineAt(line).text;
            let match:RegExpExecArray|null;
            while((match=regex.exec(text))){
                let uri=/(^| |\t)(\S*)/.exec(match[2]??'')?.[2];
                if(!uri || uri.startsWith('!')){
                    continue;
                }
                const start=match.index+(match[1]?.length??0);
                const end=start+uri.length;
                const range=new Range(line,start,line,end);

                if(isConvoProjectPath(uri)){
                    try{
                        const dir=document.isUntitled?'':path.dirname(document.fileName);
                        links.push(new DocumentLink(range,Uri.file(resolveConvoPath(uri,dir,document.uri))));
                    }catch{
                        // undefined or invalid alias
                    }
                    continue;
                }

                const protocol=getUriProtocol(uri);

                if(protocol==='std'){
                    const overrideFile=getStdImportOverrideFile(uri,document.uri);
                    links.push(new DocumentLink(range,overrideFile?Uri.file(overrideFile):Uri.parse(`${convoVirtualDocumentScheme}:${encodeURIComponent(uri)}`)));
                    continue;
                }

                if(!isRooted(uri) && !protocol && !document.isUntitled){
                    uri=normalizePath(joinPaths(getDirectoryName(document.fileName),uri));
                }

                links.push(new DocumentLink(range,Uri.parse(uri)));
            }
        }
        return links;
    }
}
