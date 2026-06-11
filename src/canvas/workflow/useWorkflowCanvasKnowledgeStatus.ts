import { useEffect, useState } from 'react';
import { readProjectKnowledgeVectorIndexStatus, type KnowledgeVectorIndexStatus } from '../../knowledge/retrieval/knowledgeRetrieval';
import { listKnowledge } from '../../knowledge/storage/knowledgeRepository';
import { scheduleCanvasIdle } from './workflowCanvasScheduler';

const knowledgeRecordCountCache = new Map<string, number>();

export function useWorkflowCanvasKnowledgeStatus(currentProjectId: string | null | undefined) {
  const projectId = currentProjectId ?? undefined;
  const [knowledgeVersion, setKnowledgeVersion] = useState(0);
  const [knowledgeRecordCount, setKnowledgeRecordCount] = useState(0);
  const [knowledgeVectorStatus, setKnowledgeVectorStatus] = useState<KnowledgeVectorIndexStatus>();

  useEffect(() => {
    function refreshKnowledgeStatus() {
      setKnowledgeVersion((value) => value + 1);
    }
    window.addEventListener('knowledge-base:changed', refreshKnowledgeStatus);
    window.addEventListener('knowledge-vector-index:changed', refreshKnowledgeStatus);
    return () => {
      window.removeEventListener('knowledge-base:changed', refreshKnowledgeStatus);
      window.removeEventListener('knowledge-vector-index:changed', refreshKnowledgeStatus);
    };
  }, []);

  useEffect(() => {
    let active = true;
    const cacheKey = `${projectId ?? 'default'}:${knowledgeVersion}`;
    const cachedCount = knowledgeRecordCountCache.get(cacheKey);
    if (typeof cachedCount === 'number') {
      setKnowledgeRecordCount((current) => (current === cachedCount ? current : cachedCount));
    }

    const cancelIdle = scheduleCanvasIdle(() => {
      if (!active) {
        return;
      }
      const count = listKnowledge(projectId).length;
      knowledgeRecordCountCache.set(cacheKey, count);
      if (active) {
        setKnowledgeRecordCount((current) => (current === count ? current : count));
      }
    }, 900);

    return () => {
      active = false;
      cancelIdle();
    };
  }, [projectId, knowledgeVersion]);

  useEffect(() => {
    let active = true;
    const cancelIdle = scheduleCanvasIdle(() => {
      void readProjectKnowledgeVectorIndexStatus(projectId)
        .then((status) => {
          if (active) {
            setKnowledgeVectorStatus(status);
          }
        })
        .catch((error) => {
          if (active) {
            setKnowledgeVectorStatus({
              enabled: false,
              indexedRecords: 0,
              indexedChunks: 0,
              reindexedRecords: 0,
              error: error instanceof Error ? error.message : 'Unable to read vector index status.',
            });
          }
        });
    }, 900);
    return () => {
      active = false;
      cancelIdle();
    };
  }, [projectId, knowledgeVersion]);

  return {
    knowledgeRecordCount,
    knowledgeVectorStatus,
  };
}
