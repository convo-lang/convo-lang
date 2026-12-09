import { HttpConvoCompletionService } from "@convo-lang/convo-lang";
import { BunSqliteConvoDb } from "@convo-lang/db-bun/BunSqliteConvoDb.js";
import { NodeFsConvoDb } from "@convo-lang/db-node/NodeFsConvoDb.js";
import { NodeSqliteConvoDb } from "@convo-lang/db-node/NodeSqliteConvoDb.js";
import { IndexDbConvoDb } from "@convo-lang/db/IndexDbConvoDb.js";
import { InMemoryConvoDb } from "@convo-lang/db/InMemoryConvoDb.js";
import { LocalStorageConvoDb } from "@convo-lang/db/LocalStorageConvoDb.js";
import { LocalStorageConvoDbInfMock } from "@convo-lang/db/LocalStorageConvoDbInfMock.js";
import { uuid } from "@iyio/common";
import { indexedDB as fakeIndexedDB } from "fake-indexeddb";

export type DbType='bun-sqlite'|'node-sqlite'|'mem'|'http'|'fs'|'local-storage'|'index-db';
export const defaultTestDbType:DbType='bun-sqlite';

/**
 * Options passed to the created test db. Options are ignored for the `http` type since they can
 * only be configured on the server.
 */
export interface TestDbOptions
{
    enableFunctions?:boolean;
    enableConvoExecution?:boolean;
    nextTokenSecret?:string;
}

export const createTestDb=(type:DbType=defaultTestDbType,options:TestDbOptions={})=>{
    return (type==='http'?
        new HttpConvoCompletionService({endpoint:"http://localhost:7222/api/convo-lang",dbName:uuid()})
    :type==='bun-sqlite'?
        new BunSqliteConvoDb({...options,name:'default',dbPath:`./data/sqlite-dbs/${uuid()}.db`})
    :type==='node-sqlite'?
        new NodeSqliteConvoDb({...options,name:'default',dbPath:`./data/sqlite-dbs/${uuid()}.db`})
    :type==='fs'?
        new NodeFsConvoDb({...options,name:'default',root:`./data/fs-dbs/${uuid()}`})
    :type==='local-storage'?
        new LocalStorageConvoDb({...options,name:'default',inf:new LocalStorageConvoDbInfMock()})
    :type==='index-db'?
        new IndexDbConvoDb({...options,name:uuid(),openDb:(name,version)=>fakeIndexedDB.open(name,version)})
    :
        new InMemoryConvoDb({...options,name:'default'}))
}
