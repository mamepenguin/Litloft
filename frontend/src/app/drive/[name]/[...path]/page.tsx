"use client";

import { useEffect } from "react";
import { useParams, useSearchParams } from "next/navigation";

import { FolderBrowser } from "@/components/FolderBrowser";
import { useSetOverrideFolderPath } from "@/components/CurrentDriveProvider";

export default function FolderPage() {
  const params = useParams();
  const searchParams = useSearchParams();
  const driveName = decodeURIComponent(params.name as string);
  const pathSegments = (params.path as string[]).map(decodeURIComponent);
  const folderPath = pathSegments.join("/");
  const tagFilter = searchParams.get("tag");

  const setOverrideFolderPath = useSetOverrideFolderPath();
  useEffect(() => {
    setOverrideFolderPath(folderPath);
    return () => setOverrideFolderPath(null);
  }, [folderPath, setOverrideFolderPath]);

  return (
    <FolderBrowser
      key={`${driveName}\u0000${folderPath}\u0000${tagFilter ?? ""}`}
      driveName={driveName}
      folderPath={folderPath}
      tagFilter={tagFilter}
    />
  );
}
