FROM nginx:alpine

# Landing page preview only. The library and billing require Vercel functions.
COPY index.html /usr/share/nginx/html/
COPY public/ /usr/share/nginx/html/public/

EXPOSE 80

CMD ["nginx", "-g", "daemon off;"]
