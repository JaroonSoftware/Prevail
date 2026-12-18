import { requestService as api } from "./Request.service"  
const API_URL = { 
  API_MANAGE: `/receipt/manage.php`, 
  API_PRINT: `/receipt/print.php`, 
  API_SEARCH: `/receipt/search.php`, 

  API_GETCODE: `/receipt/get-recode.php`, 
  API_CASH_NOTES: `/receipt/cash-notes.php`,
};
  
const ReceiptService = () => { 
  
  const create = (payload, files) => {
    const body = new FormData();
    body.append("payload", JSON.stringify(payload));
    body.append("file_count", String(files.length));
    files.forEach((file) => body.append("files[]", file.originFileObj || file));
    return api.post(API_URL.API_MANAGE, body);
  };
  const update = (parm = {}, config = {}) => api.put(`${API_URL.API_MANAGE}`, parm, config);
  const cancel = (code, config = {}) => api.delete(`${API_URL.API_MANAGE}?code=${encodeURIComponent(code)}`, config);
  const get = (code, config = {}) => api.get(`${API_URL.API_MANAGE}?code=${encodeURIComponent(code)}`, config);

  const cashNotes = (cuscode, config = {}) => api.get(`${API_URL.API_CASH_NOTES}?cuscode=${encodeURIComponent(cuscode)}`, { ignoreLoading: true, ...config });

  const code = (config = {}) => api.get(`${API_URL.API_GETCODE}`, config);
  const getprint = (code, config = {}) => api.get(`${API_URL.API_PRINT}?code=${encodeURIComponent(code)}`, config);
  
  // const search = (parm = {}, config = {}) => api.post(`${API_URL.API_GETMASTER}`, parm);
  const search = (parm = {}, config = {}) => api.post(`${API_URL.API_SEARCH}`, parm, {...config, cancle: true});

  return {
    create,
    update,
    cancel,
    get, 
    cashNotes,

    code,
    getprint,
    search,
  };
};

export default ReceiptService;