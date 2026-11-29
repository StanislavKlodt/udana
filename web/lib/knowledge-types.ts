export type KnowledgePage={id:string;title:string;author:string;editor:string;access:'team'|'private'|'selected';participants:string[];projects:string[];folder_id:string|null;version:number;deleted:number;created:string;updated:string;starred:boolean;html?:string;body?:string};
export type KnowledgeFolder={id:string;name:string;author:string;created:string};
export type KnowledgeFile={id:string;page_id:string;author:string;name:string;url:string|null;size:number;created:string;page_title?:string};
export type KnowledgeComment={id:string;page_id:string;author:string;body:string;version:number;created:string;updated:string};
export type KnowledgeRevision={version:number;title:string;html:string;editor:string;created:string};
export type KnowledgeData={pages:KnowledgePage[];folders:KnowledgeFolder[];files:KnowledgeFile[]};
export type KnowledgeDetail={page:KnowledgePage;files:KnowledgeFile[];comments:KnowledgeComment[]};
