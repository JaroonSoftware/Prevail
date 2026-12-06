import { requestService as api } from "./Request.service"  
const API_URL = {
  FILES_UPLOAD: `/files-control/uploads.php`,
  FILES_DOWNLOAD: `/files-control/download.php`,
  FILES_GETDATA: `/files-control/get.php`, 
  FILES_GET_FILELIST: `/files-control/get-filelist.php`, 
  UPLOAD_TYPE_OPTION: `/common/options-files.php`, 
  FILES_DELETE: `/files-control/del-file.php`, 
};
 

const FileService = () => {
  const fileUpload = (formData, config = {}) => api.post(API_URL.FILES_UPLOAD, formData, {
    ...config,
    headers: { "Content-Type": "multipart/form-data", ...(config.headers || {}) },
  });

  const fileGetData = (parm, config = {}) => api.post(API_URL.FILES_GETDATA, parm, { ignoreLoading : true, ...config } );
  const fileGetList = (id, config = {}) => api.get(`${API_URL.FILES_GET_FILELIST}?id=${id}`, { ignoreLoading : true, ...config });

  const fileDelete = (id, config = {}) => api.delete(`${API_URL.FILES_DELETE}?id=${id}`, { ignoreLoading : true, ...config });

  const fileDownload = (id, config = {}) => api({
    method: 'get',
    url: `${API_URL.FILES_DOWNLOAD}?id=${id}`,
    responseType: 'blob', // Set responseType to 'blob' to handle binary data (like files)
    ...config,
  }).then(response => {  
    const blob = new Blob([response.data], { type: response.headers['content-type'] }); 
    const link = document.createElement('a');
    link.href = window.URL.createObjectURL(blob);
    link.target = "_bank";
    const name = response.headers["content-disposition"]?.match(/filename\*=UTF-8\x27\x27([^;]+)/i);
    if (name) link.download = decodeURIComponent(name[1]);
    // Append the link to the document and trigger a click event
    document.body.appendChild(link);
    link.click();
     
    document.body.removeChild(link);
  });

  const uploadTypeOption = (config = {}) => api.get(`${API_URL.UPLOAD_TYPE_OPTION}?p=title`, { ignoreLoading : true, ...config });

  return {
    fileUpload,
    fileDownload,
    fileGetData,
    fileGetList,
    uploadTypeOption,

    fileDelete,
  };
};

export default FileService;