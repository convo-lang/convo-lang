import type { ConvoCodeBlock } from './convo-types.js';

export const allConvoEditorTransactionTagTypes=['start','flush','commit','abort'] as const;

/**
 * Type of a self-closing editor transaction tag
 * - start: `<START_EDITOR_TRANSACTION/>` Starts a manual transaction
 * - flush: `<FLUSH_EDITOR_TRANSACTION/>` Applies all operations before the tag in memory and unlocks their content
 * - commit: `<COMMIT_EDITOR_TRANSACTION/>` Ends the transaction. All operations are applied to disk
 * - abort: `<ABORT_EDITOR_TRANSACTION/>` Ends the transaction. No operations are applied
 */
export type ConvoEditorTransactionTagType=typeof allConvoEditorTransactionTagTypes[number];

/**
 * XML tag names of editor transaction tags
 */
export const convoEditorTransactionTagNames:Record<ConvoEditorTransactionTagType,string>={
    start:'START_EDITOR_TRANSACTION',
    flush:'FLUSH_EDITOR_TRANSACTION',
    commit:'COMMIT_EDITOR_TRANSACTION',
    abort:'ABORT_EDITOR_TRANSACTION',
};

export type ConvoEditorOperationType=(
    'write'|
    'append'|
    'prepend'|
    'find-replace'|
    'rename'|
    'delete'|
    'setMode'|
    'flush'
);

/**
 * - open: Started but not committed or aborted. Open transactions are not applied.
 * - ready: Closed by a commit tag, a script or the end of an implicit message transaction
 * - committed: Applied to disk
 * - aborted: Closed by an abort tag
 * - failed: An operation failed. Nothing is written.
 */
export type ConvoEditorTransactionStatus='open'|'ready'|'committed'|'aborted'|'failed';

/**
 * Reason a transaction was closed
 */
export type ConvoEditorTransactionEndReason='commit'|'abort'|'script'|'message-end';

export interface ConvoEditorTransaction
{
    /**
     * Standard uuid. A new id is generated each time transactions are built.
     */
    id:string;
    /**
     * Stable key built from the indexes of the first and last block of the transaction. Used to
     * track applied state across reloads.
     */
    key:string;
    status:ConvoEditorTransactionStatus;
    endReason?:ConvoEditorTransactionEndReason;
    /**
     * True if started by a START_EDITOR_TRANSACTION tag, or continued from a manual transaction
     * that was split by a script
     */
    manual:boolean;
    /**
     * Id of the transaction this transaction continues when a script splits a manual transaction
     */
    continuedFrom?:string;
    /**
     * Indexes of the messages the transaction covers
     */
    messageIndexes:number[];
    /**
     * Block index of the START tag. Undefined for implicit and continued transactions.
     */
    startBlockIndex?:number;
    /**
     * Block index of the COMMIT or ABORT tag or the script that closed the transaction
     */
    endBlockIndex?:number;
    operations:ConvoEditorOperation[];
    /**
     * In memory files. Populated when the transaction is built.
     */
    files:ConvoEditorFile[];
    error?:ConvoEditorTransactionError;
}

export interface ConvoEditorOperation
{
    /**
     * Standard uuid
     */
    id:string;
    type:ConvoEditorOperationType;
    /**
     * Resolved path. Empty for flush operations. Can be a glob for delete and setMode.
     */
    path:string;
    /**
     * Target of rename operations
     */
    destPath?:string;
    /**
     * Paths matched by delete and setMode operations. Resolved when the transaction is built.
     */
    matchedPaths?:string[];
    /**
     * Content of write, append and prepend operations
     */
    content?:string;
    noNewline?:boolean;
    findReplace?:ConvoEditorFindReplace;
    mode?:string;
    /**
     * Index of the flush group the operation belongs to. Starts at 0 and increases after each
     * flush. Flush operations use the index of the group they end.
     */
    flushIndex:number;
    /**
     * Index of the code block the operation was created from
     */
    blockIndex?:number;
    messageIndex?:number;
    /**
     * Code block the operation was created from
     */
    block?:ConvoCodeBlock;
}

export interface ConvoEditorFindReplace
{
    find:string;
    replaceWith:string;
    /**
     * Max number of matches to replace. Fewer matches is allowed, zero matches fails the transaction.
     * @default 1
     */
    count:number|'all';
    /**
     * Number of matches replaced. Set when the transaction is built.
     */
    replaceCount?:number;
}

export interface ConvoEditorFile
{
    /**
     * Standard uuid. Stays the same when the file is renamed.
     */
    id:string;
    /**
     * Current path of the file within the transaction. Updated by renames.
     */
    path:string;
    /**
     * Path content is read from on disk. Undefined for new files.
     */
    sourcePath?:string;
    /**
     * Empty array if not loaded
     */
    content:ConvoEditorFileContent[];
    loaded:boolean;
    /**
     * False if the file did not exist on disk when loaded. Undefined if not checked.
     */
    exists?:boolean;
    /**
     * True if the content has been changed by the transaction
     */
    modified:boolean;
    /**
     * Id of the last write, append, prepend or find-replace operation applied to the file. The file
     * is written to disk at the position of this operation when the transaction is committed.
     */
    lastContentOperationId?:string;
    deleted?:boolean;
}

export interface ConvoEditorFileContent
{
    /**
     * Id of the operation that created the content
     */
    operationId?:string;
    /**
     * If true the content can not be modified until the transaction is flushed. Find-replace,
     * append and prepend operations insert locked content. Full file writes insert unlocked
     * content but fail if the file contains locked content.
     */
    locked?:boolean;
    value:string;
}

/**
 * Operations of a transaction between flush points. Used for display.
 */
export interface ConvoEditorFlushGroup
{
    index:number;
    operations:ConvoEditorOperation[];
}

/**
 * - not-found: A find-replace found nothing to replace or a path did not match any files
 * - locked-overwrite: A full file write targeted a file containing locked content
 * - invalid-operation: Missing or invalid attributes or an invalid operation
 * - unclosed: The transaction was never committed or aborted
 * - fs-error: Reading or writing to the file system failed
 */
export type ConvoEditorTransactionErrorCode='not-found'|'locked-overwrite'|'invalid-operation'|'unclosed'|'fs-error';

export interface ConvoEditorTransactionError
{
    code:ConvoEditorTransactionErrorCode;
    message:string;
    operationId?:string;
    blockIndex?:number;
}

export type ConvoEditorTransactionResult=(
    {
        success:true;
        transaction:ConvoEditorTransaction;
        /**
         * Paths written by content operations
         */
        writtenPaths:string[];
        /**
         * All paths changed including written, renamed, deleted and setMode paths
         */
        changedPaths:string[];
    }|
    {
        success:false;
        transaction:ConvoEditorTransaction;
        error:ConvoEditorTransactionError;
        /**
         * Paths changed before the failure. Empty unless the failure happened while committing.
         */
        changedPaths:string[];
    }
);

/**
 * A range of content in the preview of a file created by an operation
 */
export interface ConvoEditorContentRange
{
    operationId:string;
    start:number;
    /**
     * Exclusive end index
     */
    end:number;
}

export interface ConvoEditorPreviewFile
{
    file:ConvoEditorFile;
    /**
     * Final path of the file
     */
    path:string;
    /**
     * Path of the file on disk before the transaction. Undefined for new files.
     */
    sourcePath?:string;
    /**
     * Final content. Undefined if the file is deleted or was not loaded, such as a renamed file.
     */
    content?:string;
    deleted:boolean;
    ranges:ConvoEditorContentRange[];
}

export interface ConvoEditorPreviewResult
{
    success:boolean;
    transaction:ConvoEditorTransaction;
    /**
     * Changed files. When the preview fails, only files built before the failure are included.
     */
    files:ConvoEditorPreviewFile[];
    error?:ConvoEditorTransactionError;
}

/**
 * A step applied in order. Scripts commit the transaction before them and run between transactions.
 */
export type ConvoEditorStep=(
    {type:'transaction',transaction:ConvoEditorTransaction}|
    {type:'script',block:ConvoCodeBlock,messageIndex:number}
);

/**
 * File system used to read and commit transactions. Implemented by the VSCode extension and the CLI.
 */
export interface ConvoEditorFileSystem
{
    /**
     * Returns undefined if the file does not exist
     */
    readFileAsync(path:string):Promise<string|undefined>;
    writeFileAsync(path:string,content:string):Promise<void>;
    renameAsync(from:string,to:string):Promise<void>;
    /**
     * Deletes a file or directory
     */
    deleteAsync(path:string):Promise<void>;
    setModeAsync(path:string,mode:string):Promise<void>;
    /**
     * Returns true if a file or directory exists. When not defined, rename, delete and setMode
     * paths are assumed to exist until committed.
     */
    existsAsync?(path:string):Promise<boolean>;
    /**
     * Resolves globs used by delete and setMode
     */
    matchFilesAsync?(glob:string):Promise<string[]>;
}
