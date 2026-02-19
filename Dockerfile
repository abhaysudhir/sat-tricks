FROM nginx:alpine

# Copy static files to nginx html directory
COPY index.html tricks.json /usr/share/nginx/html/

EXPOSE 80

CMD ["nginx", "-g", "daemon off;"]
